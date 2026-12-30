// The library of kinds, searched on this machine (#3696, parity row 54): `catalog`, `find`, `recommend` and
// `taxonomy`, as today's eden-god has them, read from the world's kind entries the pairing keeps in the home
// (`<home>/kinds/<world>/*.json`, souls-entry/1, #3760). Nothing is asked of a server: no words resolver, no catalogue route.
//
// A kind's words are its own: its name, its card's text, category and synonyms (keys into its `text`), and its
// look's tags. What it offers is what Souls can do with it: its slots (by name and posture), forms, point roles and
// state fields, which `--has` filters by (`slot:sit`, `form:open`, `point:grip`, `state:lit`, `owner:place`).
//
// Search scores as today's (apps/server/src/god/assets.ts `searchDefs`): the whole query as the kind's name, or as
// one of its synonyms, 100; per word (and its singular), a name 100 alone or 40 in a phrase, a name token 40, a
// synonym 45 (one word of a longer synonym 20), a form of that name 30 (what Souls use it for: `sit`, souls#6723;
// below a whole synonym, so a kind's own other name wins: `make` is the workbench, not the bed one makes), a tag 16,
// a name substring 14, a category 10, a card word 4, a tag prefix 6, a card substring 1.
// Every word must match something, unless no kind matches them all. Ties: the shorter name first.
//
// souls#6580: `recommend` answers a scene first (`scene`: the shipped and the home's saved ones, a saved one over a
// shipped one of its name) when its name or its one line fits the words, by the same word matching: per word (and its
// singular), a name token 40, a name substring 14, a word of its line 8, a substring of it 2; it fits at 12 or more.
//
// A kind whose entry has no `looks` is not drawn: the page shows nothing of a placed one (#6474, soulsimulation/soulsimulation#11627). `catalog`,
// `find` and `recommend` leave such kinds out and say how many (`left_out`); `--undrawn` keeps them, each marked
// `drawn: false`.

import { readFileSync } from 'node:fs';
import { kindsIn } from '../check/state.mjs';
import { commandPrefix } from '../cli/help-text.mjs';
import { quotedWords } from '../cli/command-names.mjs';
import { asBatch } from './lines.mjs';
import { noteOf } from './receipt-note.mjs';
import { cleanName } from '../soul/clean.mjs';
import { entriesMark, kindsDir, kindsDirs, ownKindsDir } from '../home/kinds-dir.mjs';
import { waterCommand } from './terrain/water.mjs';

/** Words that name nothing on their own (today's recommend's stop list). */
const STOP = new Set('corner a an the and or with of to in on at by for from near next some few many lots little big small large tiny huge my our its this that it is are be place put build make add want need there here very cosy cozy nice old new two three four five six seven eight nine ten one both each other into onto beside outside inside around along across under over like ones side second another full'.split(' '));
/** Before `the`, these say where a thing goes, not what it is (`a bench in the shade`). */
const WHERE = new Set(['in', 'by', 'near', 'under', 'beside']);
/** An accent is no part of a name here (`café` is `cafe`). */
const words = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/['’]s\b/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** Words for how a thing looks, not what it is: beside another word they ask for no kind of their own. */
const LOOKS = new Set('red orange yellow green blue purple violet pink brown black white grey gray golden silver turquoise beige cream dark light bright pale coloured colored painted wooden wood metal iron steel brass stone brick marble glass plastic leather round square rectangular oval long short tall low wide narrow single double plain simple ordinary pretty beautiful lovely comfortable comfy rustic modern antique vintage'.split(' '));
/** The words of `q` that name something: without those for its looks, unless there are no others. */
const naming = (qw) => { const n = qw.filter((w) => !LOOKS.has(w)); return n.length ? n : qw; };
const singular = (w) => (w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 4 && /(ches|shes|xes|ses)$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const said = (e, key) => cleanName(typeof e.text?.[key] === 'string' ? e.text[key] : key, Infinity);

/**
 * The entries a world's creator reads: those in `world`'s own folder. While it has none (a home of before,
 * `home/kinds-dir.mjs`), those its mark file lists of the one folder, else every entry there.
 * With no `world` (a home where no creator is paired yet): what any world of the home keeps.
 */
export function libraryOf(home, world) {
  const dirs = world ? [kindsDir(home, world)] : kindsDirs(home), all = Object.values(Object.assign({}, ...dirs.map((d) => kindsIn(d))));
  if (!world || dirs[0] === ownKindsDir(home, world)) return all;
  let files;
  try { files = JSON.parse(readFileSync(entriesMark(home, world), 'utf8')).files ?? []; } catch { return all; }
  const mine = new Set(files.map((f) => f.replace(/\.json$/, '')));
  return all.filter((e) => mine.has(e.kind.replaceAll(':', '.')));
}

/** Whether the page draws the kind: its entry has a `looks` section, or the parts of a kit. */
export const drawn = (e) => e?.looks != null || e?.geometry?.parts?.length > 0;
/** The records a creator made (`own`, the newest first) as `find` reads them: each kind once, with what was said of it for its card. */
const ownOnce = (own) => [...new Map([...own].reverse().map((e) => [e.kind, { ...e, card: { ...e.card, text: e.card?.text ?? ['description', 'name'].find((k) => e.text?.[k]) } }])).values()];
/** What `find` says where the creator's own kinds could not be read (`own` null). */
const OWN_UNREAD = 'not looked at: kinds you made yourself are read from the running client, and it did not answer. `status` starts it; then find again';
/** The tags of a kind's drawing, in small letters. */
const tagsOf = (e) => (e?.looks?.shape?.tags ?? e?.looks?.tags ?? []).map((t) => String(t).toLowerCase());

/** One kind as a row: what `catalog` and `find` print, and what `--json` gives. */
export function rowOf(e) {
  const card = e.card ?? {};
  const slots = Object.entries(e.slots ?? {});
  return {
    kind: e.kind,
    ...(drawn(e) ? {} : { drawn: false }),
    name: e.kind.split(':').pop().split('@')[0],
    owner: e.owner,
    category: card.category ?? null,
    ...(card.synonyms?.length ? { synonyms: card.synonyms.map((s) => said(e, s)) } : {}),
    ...(e.geometry?.bounds_mm ? { size_mm: e.geometry.bounds_mm } : {}),
    ...(slots.length ? { slots: slots.map(([n, s]) => (s.posture ? `${n}:${s.posture}` : n)) } : {}),
    ...(Object.keys(e.forms ?? {}).length ? { forms: Object.keys(e.forms) } : {}),
    ...(Object.keys(e.state ?? {}).length ? { state: Object.keys(e.state) } : {}),
    card: card.text ? said(e, card.text) : '',
    // #11054, #11240: water is dug into the ground, a hill is raised out of it
    ...(waterCommand(e.kind) ? { dig: `${commandPrefix()} god ${waterCommand(e.kind)}` } : {}),
  };
}

/** What a kind offers, as `--has` names it. */
function offers(e) {
  const has = new Set([`owner:${e.owner}`]);
  for (const [n, s] of Object.entries(e.slots ?? {})) { has.add(`slot:${n}`); if (s.posture) has.add(`slot:${s.posture}`); }
  for (const n of Object.keys(e.forms ?? {})) has.add(`form:${n}`);
  for (const p of Object.values(e.points ?? {})) if (p?.role) has.add(`point:${p.role}`);
  for (const n of Object.keys(e.state ?? {})) has.add(`state:${n}`);
  return has;
}

/** The entries in `category` (by key or its words) that offer every `has`. */
export function facet(entries, { category, has } = {}) {
  const want = [].concat(has ?? []).filter(Boolean).map((h) => String(h).toLowerCase());
  return entries.filter((e) => (!category || e.card?.category === category || said(e, e.card?.category) === category)
    && want.every((h) => offers(e).has(h)));
}

/** Every kind (filtered by `category` and `has`), sorted by category then name; with `undrawn`, the undrawn too. */
export function catalog(entries, { undrawn = false, ...opts } = {}) {
  const all = facet(entries, opts), rows = (undrawn ? all : all.filter(drawn)).map(rowOf);
  rows.sort((a, b) => String(a.category).localeCompare(String(b.category)) || a.name.localeCompare(b.name));
  return { count: rows.length, rows, left_out: all.length - rows.length };
}

/** The kinds that match `q`, best first, each with why: `[{row, score, why}]`; undrawn ones only with `undrawn`. */
export function search(entries, q, { category, has, limit = 25, undrawn = false } = {}) {
  return found(entries, q, { category, has, undrawn }).hits.slice(0, limit);
}

/** The names of the kinds nearest to `q`, a few. */
export const nearKinds = (entries, q) => search(entries, q, { limit: 5 }).map((h) => h.row.kind);

/** Every match of `q`, best first, and how many undrawn kinds were left out of them. */
export function found(entries, q, { category, has, undrawn = false } = {}) {
  const all = ranked(entries, q, { category, has }), hits = undrawn ? all : all.filter((h) => h.row.drawn !== false);
  // a kind nothing draws yet does not hide those that come near it (a coffee table with no shape: the tables)
  return { hits: hits.length || !all.length ? hits : ranked(entries.filter(drawn), q, { category, has }), left_out: all.length - hits.length };
}

function ranked(entries, q, { category, has }) {
  const pool = facet(entries, { category, has });
  const all_ = words(q), qw = naming(all_);
  if (!qw.length) return pool.map((e) => ({ row: rowOf(e), score: 0, why: [] }));
  const whole = all_.join('_'), close = all_.join('');
  const scored = pool.map((e) => {
    const row = rowOf(e), name = row.name, ntoks = name.split(/[-._]+/);
    const syns = (e.card?.synonyms ?? []).flatMap((s) => [s, said(e, s)]).map((s) => s.toLowerCase().replace(/[\s-]+/g, '_'));
    const does = Object.keys(e.forms ?? {}).map((f) => f.toLowerCase());
    const tags = tagsOf(e);
    const cat = e.card?.category ? [e.card.category, said(e, e.card.category)].map((c) => c.toLowerCase()) : [];
    const card = row.card.toLowerCase(), cwords = new Set(words(card).map(singular));
    const why = []; let score = 0, matched = 0;
    if (name === whole || name === singular(whole)) { score += 100; why.push('name'); }
    else if (all_.length > 1 && (syns.includes(whole) || syns.includes(singular(whole)))) { score += 100; matched = qw.length; why.push(`aka=${whole}`); }
    // two words for a name written as one, or one for a name of two (`book case`, `letterbox`)
    else if ([name, ...syns].some((s) => { const c = s.replaceAll('_', ''); return (c === close || c === singular(close)) && s !== whole; })) { score += 90; matched = qw.length; why.push(`close=${close}`); }
    for (const w of all_) {
      let best = 0, bestWhy = '';
      for (const [v, wgt] of [[w, 1], [singular(w), 0.95]]) {
        const cand = [];
        if (name === v) cand.push([all_.length > 1 ? 40 : 100, `name=${v}`]);
        if (ntoks.includes(v)) cand.push([40, `name~${v}`]); else if (v.length >= 3 && name.includes(v)) cand.push([14, `name*${v}`]);
        // souls#6723: a whole synonym is the kind's own other name; one word of a longer one (`sit` of `sit_to_stand`)
        // says less, and a form of that name (`sit`) is what Souls use the kind for, below the kind's own other name
        if (syns.includes(v)) cand.push([45, `aka=${v}`]); else if (syns.some((s) => s.split('_').includes(v))) cand.push([20, `aka~${v}`]);
        if (does.includes(v)) cand.push([30, `does=${v}`]);
        if (tags.includes(v)) cand.push([16, `tag=${v}`]); else if (v.length >= 4 && tags.some((t) => t.startsWith(v))) cand.push([6, `tag*${v}`]);
        if (cat.includes(v)) cand.push([10, `cat=${v}`]);
        if (cwords.has(v)) cand.push([4, `card=${v}`]); else if (v.length >= 4 && card.includes(v)) cand.push([1, `card*${v}`]);
        for (const [c, label] of cand) if (c * wgt > best) { best = c * wgt; bestWhy = label; }
      }
      // how it looks adds to a match and is none by itself
      if (best > 0) { if (qw.includes(w)) matched = Math.min(qw.length, matched + 1); score += best; why.push(bestWhy); }
    }
    return { row, score, matched, why };
  }).filter((r) => r.score > 0 && r.matched > 0);
  const all = scored.filter((r) => r.matched === qw.length);
  // none answers every word: the last one says what it is (a zinc table is a table before it is zinc)
  const last = new Set([qw.at(-1), singular(qw.at(-1))]), isIt = (r) => (!all.length && r.why.some((w) => /^(name|aka)=/.test(w) && last.has(w.split('=')[1])) ? 1 : 0);
  return (all.length ? all : scored)
    .sort((a, b) => isIt(b) - isIt(a) || b.score - a.score || a.row.name.length - b.row.name.length || a.row.name.localeCompare(b.row.name))
    .map(({ row, score, why }) => ({ row, score: Math.round(score * 10) / 10, why }));
}

/** The scene that best fits `intent` among `scenes` (`scenesHere` rows), as `recommend` gives it, or null. */
export function sceneFor(scenes, intent) {
  const qw = words(intent).filter((w) => !STOP.has(w) && w.length >= 3 && !/^\d+$/.test(w));
  // The words that say what is wanted, each with those said right beside it, no small word between (`coat rack`, `bay
  // window`); what follows `in the`, `by the` or `near the`, up to the next small word, says where, and is left out
  const order = words(intent), asked = [];
  let where = false;
  for (const [i, w] of order.entries()) {
    if (STOP.has(w)) where = w === 'the' && WHERE.has(order[i - 1]);
    else if (!where) asked.push({ w, beside: [order[i - 1], order[i + 1]].filter((x) => x && !STOP.has(x)) });
  }
  const scored = scenes.filter((s) => !s.hidden_by).map((s) => {
    const name = s.name, toks = name.split('-'), line = String(s.what ?? '').toLowerCase(), lwords = new Set(words(line).map(singular));
    let score = 0;
    // A build is one plan, with one use: a word of its name or its line's first sentence counts where every word beside it
    // is its own too, so `a rack` and `pallet rack` are the rack bay, and `a coat rack` or `a bay window` is something else
    const build = / to build\b/.test(line), first = new Set(words(line.split('. ')[0]).map(singular));
    const own = (w) => [w, singular(w)].some((v) => toks.includes(v) || first.has(v));
    for (const w of qw) {
      if (build && !asked.some((a) => a.w === w && [w, ...a.beside].every(own))) continue;
      let best = 0;
      for (const [v, wgt] of [[w, 1], [singular(w), 0.95]]) {
        const c = toks.includes(v) ? 40 : v.length >= 3 && name.includes(v) ? 14 : lwords.has(v) ? 8 : v.length >= 4 && line.includes(v) ? 2 : 0;
        best = Math.max(best, c * wgt);
      }
      score += best;
    }
    return { s, score };
  }).filter((h) => h.score >= 12).sort((a, b) => b.score - a.score || a.s.name.localeCompare(b.s.name));
  const s = scored[0]?.s;
  return s ? { name: s.name, what: s.what, footprint_m: s.footprint_m, ...(s.from ? { from: s.from } : {}), place: `${commandPrefix()} god scene place ${s.name} --at <x,z>` } : null;
}

/**
 * What to place for a purpose, per need (two-word phrases first, then single words), with the first pick of each as
 * an example batch for `souls-god batch`, every place in `root`; and the words no kind answers. Before them, the scene
 * of `scenes` that fits, with the command that places it.
 */
export function recommend(entries, intent, { per = 3, root = '<id of the room or place>', undrawn = false, scenes = [] } = {}) {
  const qw = words(intent);
  const needs = [], used = new Set(), left = new Set(), plain = qw.some((w) => !STOP.has(w) && !LOOKS.has(w));
  const pick = (h) => ({ kind: h.row.kind, category: h.row.category, ...(h.row.drawn === false ? { drawn: false } : {}), score: h.score, why: h.why });
  // The best `per` of a need, undrawn kinds among them left out (and counted) unless asked for.
  const best = (hits) => {
    const top = hits.slice(0, per);
    if (undrawn) return top;
    for (const h of top) if (h.row.drawn === false) left.add(h.row.kind);
    return hits.filter((h) => h.row.drawn !== false).slice(0, per);
  };
  for (let i = 0; i + 1 < qw.length; i++) {
    if (STOP.has(qw[i]) || STOP.has(qw[i + 1])) continue;
    const phrase = `${qw[i]} ${qw[i + 1]}`;
    // the two are one kind's name, or both are its words and one of them its name (`bus shelter` is the tram stop); a kind
    // that knows only the first (`coffee table` and the mug) is something else
    const pair = [`${qw[i]}_${qw[i + 1]}`, `${qw[i]}_${singular(qw[i + 1])}`], whole = (w) => /^(name$|close=)/.test(w) || pair.some((p) => w === `aka=${p}`);
    const isOne = (h) => h.why.some(whole) || (!LOOKS.has(qw[i]) && !LOOKS.has(qw[i + 1]) && h.score >= 20 && h.why.length >= 2 && h.why.some((w) => /^(name[=~]|aka[=~])/.test(w)));
    const strong = best(search(entries, phrase, { limit: Infinity, undrawn: true }).filter(isOne));
    if (strong.length) { needs.push({ for: phrase, picks: strong.map(pick) }); used.add(i); used.add(i + 1); i++; }
  }
  // No kind of the two words: the last says what it is, those before it what sort (`coffee table`, `stone well`), so
  // they ask for nothing of their own when it names a kind; the kind that knows them too comes first.
  const parts = String(intent ?? '').split(/[,;.:!?]+/).map(words), ends = new Set();
  let n = 0;
  for (const p of parts) { n += p.length; ends.add(n - 1); }
  const sort = new Map();
  for (let i = qw.length - 1; i > 0; i--) {
    const before = i - 1;
    if (used.has(i) || used.has(before) || STOP.has(qw[i]) || STOP.has(qw[before]) || ends.has(before)) continue;
    const head = sort.get(i)?.head ?? i, names = search(entries, qw[head], { limit: 1, undrawn: true })[0]?.why.some((w) => /^(name[=~]|aka=)/.test(w));
    if (names) { sort.set(before, { head }); used.add(before); }
  }
  for (let i = 0; i < qw.length; i++) {
    const w = qw[i];
    if (used.has(i) || STOP.has(w) || w.length < 3 || /^\d+$/.test(w) || (plain && LOOKS.has(w))) continue;
    const kindOf = qw.filter((_, k) => sort.get(k)?.head === i), more = new Map(kindOf.flatMap((k) => search(entries, k, { limit: Infinity, undrawn: true }).map((h) => [h.row.kind, h.score])));
    const hits = best(search(entries, w, { limit: Infinity, undrawn: true }).filter((h) => h.score >= 12 || h.why.every((y) => y.startsWith('cat=')))
      .map((h) => ({ h, s: h.score + Math.min(30, more.get(h.row.kind) ?? 0) })).sort((a, b) => b.s - a.s).map(({ h }) => h));
    if (hits.length) needs.push({ for: w, picks: hits.map(pick) });
  }
  const seen = new Set();
  const firsts = needs.map((n) => n.picks[0].kind).filter((k) => !seen.has(k) && seen.add(k));
  const dig = firsts.map(waterCommand).filter(Boolean).map((c) => `${commandPrefix()} god ${c}`);
  const ops = firsts.filter((kind) => !waterCommand(kind)).map((kind, i) => ({ op: 'place', name: i + 1, kind, in: root }));
  const unmatched = qw.filter((w, i) => (!used.has(i) || (sort.has(i) && !LOOKS.has(w) && !search(entries, w, { limit: 1, undrawn: true }).length)) && !STOP.has(w) && !(plain && LOOKS.has(w)) && w.length >= 3 && !/^\d+$/.test(w) && !needs.some((n) => n.for === w));
  const scene = sceneFor(scenes, intent);
  return { intent, ...(scene ? { scene } : {}), needs, example: ops, ...(dig.length ? { dig } : {}), unmatched, left_out: left.size };
}

/** The fields that lay a thing over an area or along a line: its outline, its line. */
const OVER = [11, 16];
/** A building plan (a rack's bay, a deck): its marks are for its builders, and it shows as its parts are built. */
export const isPlan = (e) => tagsOf(e).includes('plan') || e?.children?.build !== undefined;
/** Something Souls do together (a handshake, push-ups): its entry says who does what in it, and there is nothing of it to see. */
const isDone = (e) => e?.roles !== undefined;
/** The drawn kind that comes nearest to `e`, of its own sort: one whose whole name, or an other name no second has, is a word of
 *  its (a tool library's timber bookshelf: a bookshelf); else the best match of its name or another name of it with a word of it
 *  in its own names (a drying line: a laundry line). One that is its sort by its last word (a beach sign: a sign) is looked for
 *  under every sort. Undefined where none has, and for what Souls do. */
export function nearestDrawn(entries, e) {
  if (isDone(e)) return undefined;
  const said_ = rowOf(e), like = entries.filter((o) => drawn(o) && !isPlan(o) && !isDone(o) && o.owner === e.owner), others = said_.category === null ? [] : like.filter((o) => o.card?.category === said_.category);
  const split = (s) => String(s).toLowerCase().split(/[-_\s]+/), its = (row) => [row.name, ...(row.synonyms ?? [])].flatMap(split);
  const called = (from, w) => {
    const rows = from.map(rowOf), by = rows.filter((r) => (r.synonyms ?? []).some((s) => String(s).toLowerCase() === w)), named = by.filter((r) => split(r.name).at(-1) === w);
    return rows.find((r) => r.name === w) ?? (by.length === 1 ? by[0] : named.length === 1 ? named[0] : undefined);
  };
  const parts = split(said_.name), sort = said_.category;
  const same = parts.length < 2 ? undefined : (parts.at(-1) === sort ? called(like, sort) : undefined) ?? parts.toReversed().filter((w) => w.length > 2 && w !== sort).map((w) => called(others, w)).find(Boolean);
  if (same) return same.kind;
  for (const q of [said_.name, ...(said_.synonyms ?? [])]) {
    const said = split(q), own = said.filter((w) => w.length > 2 && w !== sort), hit = ranked(others, said.join(' '), {}).find((h) => own.some((w) => its(h.row).includes(w)));
    if (hit) return hit.row.kind;
  }
}
/** What a place of a kind whose entry gives it no shape carries (soulsimulation/soulsimulation#11627): a note, after the one its
 *  `answer` has already, if any. A thing: most likely nobody sees it, how to look, and the nearest kind that has a shape with the
 *  command that puts it there. The page can draw one all the same (it may know a newer entry than this world has), so the note
 *  says no more than the entry does. Ground at a point goes over an area; what is laid over one has no note. A
 *  kind with no entry in `kindsOf()` has none. */
export function undrawnNote(req, kindsOf, answer = {}, prefix = commandPrefix()) {
  const w = req?.world?.verb === 'place' ? req.world : null, laid = w && ['area', 'rect', 'circle', 'path'].some((k) => w[k] !== undefined) && ['scatter', 'each', 'row'].every((k) => w[k] === undefined);
  const placed = [...(req?.ops ?? []).filter((o) => o?.op === 'place' && !Object.keys(o.fields ?? {}).some((f) => OVER.includes(Number(f)))).map((o) => o.kind), ...(w && !laid ? [w.kind] : [])];
  if (!placed.length) return {};
  const kinds = kindsOf();
  const entryOf = (k) => kinds[k] ?? [Object.values(kinds).filter((e) => e.kind.split(':').pop() === k)].find((m) => m.length === 1)?.[0];
  const held = [...new Set(placed.flatMap((k) => (typeof k === 'string' ? k.split(',') : [])))].filter(entryOf), one = held.length === 1, says = [];
  const none = held.filter((k) => !drawn(entryOf(k)) && !isPlan(entryOf(k))), are = (list, single, several) => (one ? `this ${single}` : `${list.join(', ')} ${list.length === 1 ? single : several}`);
  const done = none.filter((k) => isDone(entryOf(k))), ground = none.filter((k) => entryOf(k).owner === 'place'), bare = none.filter((k) => !done.includes(k) && !ground.includes(k));
  if (bare.length) {
    const near = nearestDrawn(Object.values(kinds), entryOf(bare[0])), ids = one ? Object.values(answer.names ?? {}).filter((id) => typeof id === 'string') : [];
    const how = !near ? '' : ids.length ? `. If nothing is there: \`${prefix} god select --ids ${ids.join(',')} --replace ${near}\` puts ${near} there, which has one` : `. ${near} has one: \`${prefix} god place ${near}\`, with the same words`;
    says.push(`${are(bare, 'has', 'have')} no shape in ${bare.length === 1 ? 'its entry' : 'their entries'}, so most likely nobody sees ${bare.length === 1 ? 'it' : 'them'}${ids.length ? `: \`${prefix} god look ${ids[0]}\` shows` : ''}${how}`);
  }
  if (ground.length) says.push(`${are(ground, 'is', 'are')} ground: nothing is seen of ${ground.length === 1 ? 'it' : 'them'} at a point; \`${prefix} god place ${ground[0]} --rect cx,cz,w,d\` lays it over an area`);
  if (done.length) says.push(`${are(done, 'is', 'are')} something Souls do together: there is nothing to see of it`);
  const plans = held.filter((k) => isPlan(entryOf(k)));
  if (plans.length) says.push(`${are(plans, 'is', 'are')} ${plans.length === 1 || one ? 'a building plan: it shows as its' : 'building plans: they show as their'} parts are built`);
  return says.length ? noteOf([answer, { note: says.join('. ') }]) : {};
}

/** Where to go when no kind is what the owner means: the words of `god model` (help model), for `words` the library has nothing for. */
const yourOwn = (words) => `no kind here is ${words.map((w) => `"${w}"`).join(' or ')}: any shape, with its own surfaces, is a short script of yours: \`${commandPrefix()} god model ${words.join('_').replace(/[^a-z0-9_]/g, '').replace(/^[^a-z]+/, '').slice(0, 40) || 'my_thing'}\` (help model)`;
/** Whether a kind of `hits` goes by a word that was asked for, and not only is of its sort. */
const byName = (hits) => hits.some((h) => h.why.some((w) => /^(name|aka)[=~]/.test(w)));

/** The library's shape: categories with counts and a few kinds each, and what kinds offer (`--has` names) with counts. */
export function taxonomy(entries) {
  const cats = new Map(), has = new Map();
  for (const e of entries) {
    const c = e.card?.category ?? '(none)';
    const at = cats.get(c) ?? { category: c, label: e.card?.category ? said(e, c) : '(none)', count: 0, kinds: [] };
    at.count++; if (at.kinds.length < 6) at.kinds.push(rowOf(e).name);
    cats.set(c, at);
    for (const h of offers(e)) has.set(h, (has.get(h) ?? 0) + 1);
  }
  const by = (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]);
  const group = (p) => Object.fromEntries([...has].filter(([h]) => h.startsWith(p)).sort(by));
  return {
    kinds: entries.length,
    categories: [...cats.values()].sort((a, b) => b.count - a.count || a.category.localeCompare(b.category)),
    has: { owner: group('owner:'), slot: group('slot:'), form: group('form:'), point: group('point:'), state: group('state:') },
  };
}

const leftOut = (n) => (n ? ` (${n} not drawn left out; --undrawn shows them)` : '');
const metres = (mm) => mm.map((v) => (v / 1000).toFixed(2).replace(/\.?0+$/, '')).join('x');
/** Whether the command a kind is made by raises ground (#11240), and doesn't dig it. */
const raises = (command) => / eden:(?:hill|mountain) /.test(command);
const line = (r) => `${r.kind} [${r.category ?? '-'}] ${r.size_mm ? `${metres(r.size_mm)} m` : r.owner}${r.slots ? ` {${r.slots.join(',')}}` : ''}${r.forms ? ` (${r.forms.join(',')})` : ''}${r.synonyms ? ` aka ${r.synonyms.join(', ')}` : ''}${r.card ? ` - ${r.card}` : ''}${r.dig ? ` ${raises(r.dig) ? 'Raise it' : 'Dig it'}: ${r.dig}` : ''}${r.drawn === false ? ' (not drawn: nobody sees it)' : ''}`;

/** What `find` leaves out by its filters though its name was asked for, with the command that finds it; null for nothing. */
function leftByFilter(entries, q, { category, has, undrawn }) {
  for (const f of [...(category && has.length ? [{ has }, { category }] : []), {}]) {
    const hits = found(entries, q, { has: [], ...f, undrawn }).hits.slice(0, 25), one = byName(hits) && hits[0].row;
    if (one) return `${one.kind} is there, in ${one.category ?? 'no category'}: \`${commandPrefix()} god find ${/^[\p{L}\d ]+$/u.test(q) ? q : quotedWords(q)}${f.category ? ` --category ${f.category}` : ''}${(f.has ?? []).map((h) => ` --has ${h}`).join('')}\``;
  }
  return null;
}

/** The four verbs' words, answered from `entries`: JSON, or with `--lines` the lines today's eden-god prints. `own`: the records the creator
 *  made here, for `find`, which marks them `yours`; null where they could not be read, and undefined where nobody asked. */
export function answer(verb, args, entries, { scenes = [], own: made } = {}) {
  const a = [...args];
  const opt = (n) => { const k = a.indexOf(n); if (k < 0) return undefined; const v = a[k + 1]; a.splice(k, 2); return v; };
  const flag = (n) => { const k = a.indexOf(n); if (k < 0) return false; a.splice(k, 1); return true; };
  const json = !flag('--lines'), every = flag('--all'), undrawn = flag('--undrawn');
  const category = opt('--category'), per = opt('--per');
  const has = []; for (let h; (h = opt('--has')) !== undefined;) has.push(h);
  const q = a.join(' ').trim();
  if (!entries.length) return { ok: false, code: 'no-library', detail: 'no kind entries in this home', fix: `pair with the world first (${commandPrefix()} god pair <world url> --creator <grant>): the pairing keeps its kinds` };
  if (verb === 'catalog') {
    const d = catalog(entries, { category, has, undrawn });
    return json ? { ok: true, ...d } : `${d.count} kinds${category ? ` in ${category}` : ''}${leftOut(d.left_out)}. Line: kind [category] size {slots} (forms) aka synonyms - card. Place one by its kind.\n${d.rows.map(line).join('\n')}`;
  }
  if (verb === 'find') {
    if (!q && !category && !has.length) return { ok: false, code: 'usage', detail: 'find <words> [--category c] [--has slot:sit|form:open|point:grip|state:lit] [--all] [--undrawn]' };
    const mine = ownOnce(made ?? []), names = new Set(mine.map((e) => e.kind));
    entries = [...entries.filter((e) => !names.has(e.kind)), ...mine];
    const f = found(entries, q, { category, has, undrawn }), hits = f.hits.slice(0, every ? 500 : 25).map((h) => (names.has(h.row.kind) ? { ...h, row: { ...h.row, yours: true } } : h)), unread = made === null ? { own_kinds: OWN_UNREAD } : {};
    // a kind of that name which the filters left out is there: nobody has to make one
    const past = q && !byName(hits) && (category || has.length) ? leftByFilter(entries, q, { category, has, undrawn }) : null;
    const own = past ? { without: past } : q && !byName(hits) ? { your_own: yourOwn(words(q)) } : {};
    if (json) return { ok: true, matches: hits.map((h) => ({ ...h.row, score: h.score, why: h.why })), left_out: f.left_out, ...own, ...unread };
    if (!hits.length) return `nothing matches${q ? ` "${q}"` : ''}${category ? ` in ${category}` : ''}${has.length ? ` with ${has.join(', ')}` : ''}${leftOut(f.left_out)}. Try \`${commandPrefix()} god recommend <what you want>\` or \`${commandPrefix()} god taxonomy\`.${own.without ? ` ${own.without}.` : own.your_own ? ` Or: ${own.your_own}.` : ''} One that does something: \`${commandPrefix()} god help acts\` has a whole one to copy.`;
    return [`${hits.length} match${q ? ` "${q}"` : ''}${leftOut(f.left_out)}:`, ...hits.map((h) => `${line(h.row)}${h.row.yours ? ' (yours)' : ''}${h.why.length ? `  <${h.why.join(' ')}>` : ''}`), ...(unread.own_kinds ? [`kinds of your own: ${unread.own_kinds}`] : [])].join('\n');
  }
  if (verb === 'recommend') {
    if (!q) return { ok: false, code: 'usage', detail: 'recommend <what you want to make>, e.g. recommend a camp with a fire and chairs' };
    const d = recommend(entries, q, { per: Math.min(8, Math.max(1, Number(per ?? 3) || 3)), undrawn, scenes });
    const own = d.unmatched.length ? { your_own: yourOwn(d.unmatched) } : {};
    // the picks as commands, a line each: one edit
    const { example, ...rest } = d, together = example.length ? asBatch(example.map((o) => `place ${o.kind} --at <x,z>`)) : null;
    if (json) return { ok: true, ...rest, ...(together ? { example: together } : {}), ...own };
    return [
      `for "${q}"${leftOut(d.left_out)}:`,
      ...(d.scene ? [`scene: ${d.scene.name} (${d.scene.footprint_m.join('x')} m) - ${d.scene.what} The whole place, one edit: ${d.scene.place}`] : []),
      ...d.needs.map((n) => `- ${n.for}: ${n.picks.map((p) => `${p.kind} [${p.category ?? '-'}]`).join(', ')}`),
      ...(d.dig ?? []).map((c) => `${raises(c) ? 'a hill is raised ground' : 'water is dug'}, an edit of its own: ${c}`),
      ...(d.unmatched.length ? [`not in the library: ${d.unmatched.join(', ')} (see taxonomy). ${own.your_own}; one that does something: \`${commandPrefix()} god help acts\``] : []),
      ...(together ? [`example, one edit (the first pick of each need; put its spot in each line): ${together}`] : []),
    ].join('\n');
  }
  if (verb === 'taxonomy') {
    const d = taxonomy(entries);
    if (json) return { ok: true, ...d };
    const list = (o) => { const e = Object.entries(o); return e.slice(0, 24).map(([h, n]) => `${h} ${n}`).join(', ') + (e.length > 24 ? `, and ${e.length - 24} more (without --lines, all)` : ''); };
    return [
      `${d.kinds} kinds. Categories (count; find one with \`${commandPrefix()} god find --category <category>\`):`,
      ...d.categories.map((c) => `  ${c.category}${c.label !== c.category ? ` (${c.label})` : ''}: ${c.count} - ${c.kinds.join(', ')}${c.count > c.kinds.length ? ', ...' : ''}`),
      'What kinds offer (filter with `--has <name>`):',
      ...Object.entries(d.has).map(([g, o]) => `  ${g}: ${list(o)}`),
    ].join('\n');
  }
  return { ok: false, code: 'usage', detail: 'catalog, find, recommend or taxonomy' };
}
