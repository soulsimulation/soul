#!/usr/bin/env node
// Measure first (soulsimulation/soulsimulation#6446): which placed kinds lack an everyday other name or a named part, what a
// test world names only by its kind, and which tuning misses of the search set a name would fix. It counts; it edits
// no kind and no world.
//
//   SOULS_CHECKOUT=<a souls checkout> node tools/client-eval/names/kinds-report.mjs
//       [--rows <a folder the search runner kept (run.mjs --keep)>] [--misses <the search runner's printed output>]
//       [--write <report.json>] [--table]
//
// 1. Kinds: every entry (`content/kinds/*/*.json`, souls-entry/1) that Eden's or Mars's template places
//    (`content/worlds/{eden,mars}/map.json`), most placed first: how many, its other names (`card.synonyms`, the words
//    of its text table), the everyday other name it lacks (this report's judgement, `OTHER_NAME`, one word at most), and
//    its slots and points a person would name, with the name. A slot is named from its own facts as #6451 names it
//    ("left seat" from `left` and posture `sit`); where that is not what a person says, the report gives the name a
//    card should carry (`SLOT_NAME`). A point is offered only by a card's name (#6451), so each point a person would
//    name (`POINT_NAME`) needs one. A part a card already names (`card.parts`) is counted as named.
// 2. Worlds: from a Soul's copy as the search runner leaves it (`--rows`: `<world>/searcher/.souls`), read through the
//    client's own `rowsOf`: named regions, buildings and places, and labelled parts, with no other name and no
//    description; things whose only name is their kind's and a counter.
// 3. Misses: each tuning miss the search runner printed (`--misses`; it prints the held-out third's measures only, and
//    this never asks for more): the name that would fix it and its layer, or "not a naming miss" with why (`MISSES`).
//    A printed miss with no line here fails the report.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMain } from '../../lib/is-main.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const words = (key) => String(key).replace(/([a-z])(\d)/g, '$1 $2').replace(/_/g, ' ');

// ---- The report's judgements ----------------------------------------------------------------------------------------

/** The everyday other name a placed kind lacks, one at most (the author's judgement, 7 Dec 2026). A kind not here has
 *  the name a person would say among its own or its id's words. */
export const OTHER_NAME = {
  'eden:stool': 'bar stool', 'eden:dresser': 'chest of drawers', 'eden:bed': 'double bed', 'eden:bench_seat': 'bench',
  'eden:bookshelf': 'shelves', 'eden:armchair': 'easy chair', 'eden:planter': 'garden bed', 'eden:bench': 'park bench',
  'eden:bookcase': 'bookshelf', 'eden:sleeping_mat': 'bedroll', 'eden:long_table': 'trestle table',
  'eden:theatre_row': 'theatre seats', 'eden:rail_track': 'railway', 'eden:leaf_litter': 'fallen leaves',
  'eden:office_desk': 'computer desk', 'eden:picnic_table': 'picnic bench', 'eden:chalkboard': 'blackboard',
  'eden:koi': 'fish', 'eden:flagpole': 'flag', 'mars:two_by_four': 'joist', 'eden:office_chair': 'swivel chair',
  'eden:bunting': 'flags', 'mars:rack_upright': 'frame', 'mars:rack_upright_12ft': 'frame', 'mars:timber_bent': 'frame',
  'mars:stair_flight': 'stairs', 'mars:rack_bay': 'pallet rack', 'mars:shade_site': 'shade', 'mars:shade_cloth': 'shade',
  'mars:deck_bay': 'deck', 'eden:bird_table': 'bird feeder', 'eden:log': 'fallen tree', 'eden:bollard': 'post',
  'eden:hydrant': 'fire hydrant', 'eden:stump': 'tree stump', 'eden:buffer_stop': 'buffers', 'eden:bunk': 'bunk bed',
  'eden:dome_roof': 'dome', 'eden:garden_wall': 'wall', 'eden:plywood_stack': 'plywood', 'eden:timber_pile': 'lumber',
  'eden:totem': 'totem pole', 'eden:amphitheatre_steps': 'stone seats', 'eden:annex_portico': 'porch',
  'eden:bass_stand': 'guitar stand', 'eden:big_top_canopy': 'circus tent', 'eden:conference_question': 'question',
  'eden:carousel': 'ride', 'eden:big_wheel': 'ride', 'eden:helter_skelter': 'ride',
};

/** Points a person names, by key → the name a card should give it. Stand points, join points and plain grips
 *  (`grip`, `grip_2`, `top`, `edge`, `rim`, `trunk`) are not here: a person does not ask for them by name. */
export const POINT_NAME = {
  handle: 'handle', keyhole: 'keyhole', switch: 'switch', power: 'power button', tap: 'tap', taps: 'taps', spout: 'spout',
  lock: 'lock', keys: 'keys', button: 'button', wick: 'wick', wheel: 'wheel', vent_pole: 'vent pole', tuner: 'tuning dial',
  tonearm: 'tonearm', toggle: 'flap toggle', tiller: 'tiller', shutter: 'shutter', screen: 'screen', rose: 'rose',
  left_handle: 'left handle', right_handle: 'right handle', handle_left: 'left handle', handle_right: 'right handle',
  left_bar: 'left bar', right_bar: 'right bar', regulator: 'regulator', pull_cord: 'pull cord', paddle: 'paddle',
  oar_grips: 'oars', neck: 'neck', mouth: 'letter slot', lid: 'lid', knob: 'knob', key: 'ignition key',
  joystick: 'joystick', hatch: 'hatch', handlebar: 'handlebars', doors: 'doors', door: 'door', cue_ball: 'cue ball',
  control: 'controls', cleat: 'cleat', brake: 'brake', barbell: 'barbell', bar: 'bar', page: 'page', outlet: 'plughole',
  fruit: 'apples', channel: 'channel button',
};
const POINT_ROLES = new Set(['grip', 'contact', 'outlet']);

/** Slots whose name from their own facts is not what a person says: key (or `kind/key`) → the card's name, or null
 *  for a slot that is the thing itself or its inside (a person says "in the bin", not a part's name). */
export const SLOT_NAME = {
  j1: 'joist 1', j2: 'joist 2', j3: 'joist 3', j4: 'joist 4', j5: 'joist 5', s1: 'first sheet', s2: 'second sheet',
  upright_a: 'first frame', upright_b: 'second frame', bent_a: 'first frame', bent_b: 'second frame',
  beam_high_l: 'high left beam', beam_high_r: 'high right beam', beam_low_l: 'low left beam', beam_low_r: 'low right beam',
  rail_l: 'left rail', rail_r: 'right rail', on_top: 'top', rail: 'hanging rail', circle: 'throwing circle',
  in_1: null, in_2: null, in_3: null, inside: null, out: null, soak: null, sling: null, sleep: null, mat: null,
  'eden:bed/left': 'left side', 'eden:bed/right': 'right side', 'eden:bunk/lower': 'lower bunk', 'eden:bunk/upper': 'upper bunk',
  'eden:rowing_boat/oars': 'rowing seat',
  side_a_1: 'side A, first place', side_a_2: 'side A, second place', side_b_1: 'side B, first place', side_b_2: 'side B, second place',
};

const NOUN = { sit: 'seat', lie: 'place', body: 'place' };
/** Words that already say a place to sit or lie: a key holding one takes no posture word. */
const SEATS = /\b(seat|place|bench|bunk|bed|berth|saddle|stool|horse|gondola|log|cabin|helm|swing|rim|end|lectern|spot|rider|driver|fireman|galley)\b/;
/** A slot's name from its own facts (#6451): its key in words, and its posture's word where the key lacks one
 *  ("left seat" from `left`, sit; "seat 3" from `seat_3`; "shelf 2" from `shelf2`). */
export function autoName(key, slot = {}) {
  const w = words(key), noun = NOUN[slot.posture ?? slot.admits];
  return !noun || SEATS.test(w) ? w : `${w} ${noun}`;
}

/** The parts of one entry a person would name: `{at, of, name, auto?, needs}` — `needs` true when a card must say it
 *  (every named point; a slot whose own name is not what a person says), false when its card or its facts say it. */
export function partsOf(entry) {
  const named = new Map((entry.card?.parts ?? []).map((p) => [p.at, entry.text?.[p.name] ?? words(p.name)]));
  const out = [];
  for (const [key, slot] of Object.entries(entry.slots ?? {})) {
    const auto = autoName(key, slot), over = `${entry.kind}/${key}` in SLOT_NAME ? SLOT_NAME[`${entry.kind}/${key}`] : SLOT_NAME[key];
    if (over === null) continue;
    const name = named.get(key) ?? over ?? auto;
    out.push({ at: key, of: 'slot', name, auto, needs: !named.has(key) && over !== undefined && over !== auto });
  }
  for (const [key, point] of Object.entries(entry.points ?? {})) {
    if (!POINT_ROLES.has(point.role) || !POINT_NAME[key]) continue;
    out.push({ at: key, of: 'point', name: named.get(key) ?? POINT_NAME[key], needs: !named.has(key) });
  }
  return out;
}

/** Each tuning miss of the search run (the runner's printed list): the name that fixes it and its layer, or why it
 *  is not a naming miss. Layers: the kind's card, the god's label, the pass's "also called", the pass's "used for". */
export const MISSES = {
  e024: { name: 'circus tent', layer: 'the pass\'s also called', on: 'the festival meadow\'s big top (a hall named only by its slug)' },
  e029: { name: 'high street', layer: 'the pass\'s also called', on: 'the old town\'s market street' },
  e031: { name: 'docks', layer: 'the pass\'s also called', on: 'the harbour and the marina (today the piers win on their kind\'s "dock")' },
  e082: { name: 'ride', layer: 'the kind\'s card', on: 'carousel, big wheel, helter-skelter: "fairground ride"' },
  e090: { name: 'train station', layer: 'the pass\'s also called', on: 'the railway station and its platform' },
  e093: { naming: false, why: 'what the radio is playing is its state (a station), which find does not read; "radio" alone finds it' },
  e122: { naming: false, why: 'the words are there (the kind\'s "boat", the row\'s use "fish the lake"); find does not match "fishing" to "fish"' },
  m031: { name: 'movie theater', layer: 'the pass\'s also called', on: 'the Cinema (its other names lack the American one)' },
  m065: { name: 'Mimos floor', layer: 'the god\'s label', on: 'the room whose title lists its sofa outranks the sofa: the title without the contents' },
  m075: { name: 'classroom', layer: 'the god\'s label', on: 'the laptop desk stands in Chiba, in no place named classroom' },
  m079: { name: 'make coffee', layer: 'the pass\'s used for', on: 'the coffee counter (a drawer called "coffee" comes first)' },
  m081: { name: 'fill a watering can', layer: 'the pass\'s used for', on: 'the water tank' },
  m089: { name: 'watch a film', layer: 'the pass\'s used for', on: 'the Cinema (its description says films; find answers nothing)' },
  m092: { naming: false, why: '"free" is a bay\'s occupancy; the showers building carries the same word and comes first (scale and state)' },
  h009: { name: 'lecture hall', layer: 'the pass\'s also called', on: 'the presentation hall (named only by its slug)' },
  h035: { naming: false, why: 'ambiguous on purpose: two right halls are in the first three; the start point first also says "lab"' },
};

// ---- Report 1: kinds ------------------------------------------------------------------------------------------------

/** Every entry of a checkout's library, by kind. */
export function library(souls) {
  const out = new Map(), root = join(souls, 'content/kinds');
  for (const fam of readdirSync(root, { withFileTypes: true })) {
    if (!fam.isDirectory()) continue;
    for (const f of readdirSync(join(root, fam.name))) {
      if (!f.endsWith('.json')) continue;
      const e = JSON.parse(readFileSync(join(root, fam.name, f), 'utf8'));
      if (e.format === 'souls-entry/1') out.set(e.kind, { ...e, file: `content/kinds/${fam.name}/${f}` });
    }
  }
  return out;
}

/** The kinds placed in the two templates, most placed first. A map row names its entry (`entry`) or, for a kind that
 *  joins parts, its kind (`kind`); a base row's entry has no file (a card from the template's def, the base forms). */
export function kindsReport(souls) {
  const lib = library(souls), placed = new Map();
  for (const world of ['eden', 'mars']) {
    const map = JSON.parse(readFileSync(join(souls, `content/worlds/${world}/map.json`), 'utf8'));
    for (const r of map.rows) {
      const kind = r.entry ?? r.kind;
      if (!kind) continue;
      const p = placed.get(kind) ?? { eden: 0, mars: 0, base: false };
      p[world] += r.placed ?? 0;
      p.base ||= r.forms === 'base' && !lib.has(kind);
      placed.set(kind, p);
    }
  }
  const rows = [...placed].map(([kind, p]) => {
    const e = lib.get(kind);
    const synonyms = (e?.card?.synonyms ?? []).map((s) => e.text?.[s] ?? words(s));
    const parts = e ? partsOf(e) : [];
    return {
      kind, placed: p.eden + p.mars, eden: p.eden, mars: p.mars, entry: e?.file ?? null, ...(p.base ? { base: true } : {}),
      synonyms, otherName: OTHER_NAME[kind] ?? null,
      slots: Object.keys(e?.slots ?? {}), points: Object.keys(e?.points ?? {}), named: (e?.card?.parts ?? []).length,
      parts, needsPart: parts.some((x) => x.needs),
    };
  });
  return rows.sort((a, b) => b.placed - a.placed || a.kind.localeCompare(b.kind));
}

// ---- Report 2: worlds -----------------------------------------------------------------------------------------------

/** The rows of a Soul's copy the search runner kept, read through the client's own `rowsOf`. */
async function copyRows(home, pkg) {
  const { rowsOf } = await import('../../../src/brief/copy.mjs');
  const { loadInto, readSaved } = await import('../../../src/daemon/saved-copy.mjs');
  const soul = readdirSync(join(home, 'souls'))[0], rt = join(home, 'souls', soul, 'runtime');
  const saved = readSaved({ copy: join(rt, 'copy.records'), copyHead: join(rt, 'copy.json') }, {});
  if (!saved.head) throw new Error(`the Soul's saved copy did not read back: ${saved.why}`);
  const wire = await import(pathToFileURL(join(pkg, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(pkg, 'replica_bg.wasm')) });
  const copy = new wire.Copy();
  loadInto(copy, saved);
  return [...rowsOf(copy).values()];
}

const kindWord = (k) => String(k).replace(/@.*$/, '').replace(/^.*:/, '');
/** One world's rows: named regions, buildings and places, and labelled parts, with no other name and no description
 *  (grouped by name, most first); things whose only name is their kind's: its kind and a counter, or a slug of its kind's words (grouped by kind). */
export function worldReport(rows) {
  const bare = (r) => !r.aliases?.length && !r.what;
  const counter = (r) => r.name === `${kindWord(r.kind)} ${String(r.id).split('-').at(-1)}`;
  // A template slug made of its kind's words and a counter at most ("chair-12", "bench_seat-3") says only the kind too.
  const kindSlug = (r) => { const k = new Set(kindWord(r.kind).split('_')), t = String(r.name).toLowerCase().split(/[-_\s]+/).filter((x) => x && !/^\d+$/.test(x)); return t.length > 0 && t.every((x) => k.has(x)); };
  const titled = (r) => !counter(r) && !/^[a-z0-9_]+(-[a-z0-9_]+)*$/.test(String(r.name));
  const group = (xs, key) => Object.entries(xs.reduce((m, r) => ((m[key(r)] = (m[key(r)] ?? 0) + 1), m), {})).sort((a, b) => b[1] - a[1]);
  const named = rows.filter((r) => ['region', 'building', 'place'].includes(r.scale) && titled(r));
  const parts = rows.filter((r) => r.scale === 'part');
  const things = rows.filter((r) => r.scale === 'thing');
  const kindOnly = things.filter((r) => (counter(r) || kindSlug(r)) && bare(r) && !r.uses?.length);
  return {
    rows: rows.length,
    named: { all: named.length, bare: named.filter(bare).length, byName: group(named.filter(bare), (r) => r.name) },
    parts: { all: parts.length, bare: parts.filter(bare).length, names: parts.filter(bare).map((r) => r.name) },
    things: { all: things.length, kindOnly: kindOnly.length, slugOnly: things.filter((r) => !counter(r) && !kindSlug(r) && !titled(r) && bare(r) && !r.uses?.length).length, byKind: group(kindOnly, (r) => kindWord(r.kind)) },
  };
}

// ---- Report 3: misses -----------------------------------------------------------------------------------------------

/** The tuning misses the search runner printed: `<id> <world> <class>/<scale>: asked "<q>"`, then got and expected. */
export function printedMisses(text) {
  const out = [], lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = /^([a-z]\d{3}) (\w+) ([\w-]+)\/(\w+): asked "(.*)"$/.exec(lines[i]);
    if (!m) continue;
    const got = /^\s+got\s+(.*)$/.exec(lines[i + 1] ?? '')?.[1] ?? '';
    out.push({ id: m[1], world: m[2], class: m[3], scale: m[4], q: m[5], got: got === 'nothing' ? null : got.split(' | ')[0].replace(/ \[.*$/, '') });
  }
  return out;
}

export function missesReport(printed) {
  const lines = printed.map((m) => ({ ...m, ...(MISSES[m.id] ?? {}) }));
  const unjudged = lines.filter((m) => !MISSES[m.id]).map((m) => m.id);
  if (unjudged.length) throw new Error(`tuning misses with no line in MISSES: ${unjudged.join(', ')}`);
  return lines.map((m) => ({ ...m, naming: m.naming !== false }));
}

// ---- The table ------------------------------------------------------------------------------------------------------

/** The report as one table of at most 60 lines for the pull request. */
export function table(report) {
  const { kinds, misses, worlds } = report, L = [];
  const placedNeedingPart = kinds.filter((k) => k.needsPart);
  L.push(`**${report.headline.namingMisses} of ${misses.length}** tuning misses a name alone would fix. **${placedNeedingPart.length} of ${kinds.length}** placed kinds need a part named in their card; ${kinds.filter((k) => k.otherName).length} lack an everyday other name.`);
  L.push('', '| Miss | Asked | Name that fixes it | Layer |', '| --- | --- | --- | --- |');
  for (const m of misses) L.push(`| ${m.id} | ${m.q} | ${m.naming ? m.name : 'not a naming miss'} | ${m.naming ? m.layer : m.why} |`);
  if (worlds) {
    L.push('', '| World | Rows | Named places, no other name or description | Labelled parts, bare | Things named by their kind\'s words only / by a slug only |', '| --- | --- | --- | --- | --- |');
    for (const [w, r] of Object.entries(worlds)) L.push(`| ${w} | ${r.rows} | ${r.named.bare} of ${r.named.all} | ${r.parts.bare} of ${r.parts.all} | ${r.things.kindOnly} / ${r.things.slugOnly} of ${r.things.all} |`);
  }
  L.push('', '| Kind (placed) | Other names | Lacks | Parts to name in the card |', '| --- | --- | --- | --- |');
  const shown = kinds.filter((k) => k.otherName || k.needsPart).slice(0, 60 - L.length - 1);
  for (const k of shown) L.push(`| ${k.kind.replace(/^eden:/, '')} (${k.placed}) | ${k.synonyms.slice(0, 3).join(', ') || '—'} | ${k.otherName ?? ''} | ${k.parts.filter((p) => p.needs).map((p) => `${p.at} → ${p.name}`).join(', ')} |`);
  L.push(`(${shown.length} of ${kinds.filter((k) => k.otherName || k.needsPart).length} kinds to work on, most placed first; all ${kinds.length} are in kinds-report.json.)`);
  return L.join('\n');
}

// ---- The run --------------------------------------------------------------------------------------------------------

function replicaPkg(souls) {
  if (process.env.V2_REPLICA_PKG) return process.env.V2_REPLICA_PKG;
  const r = spawnSync(process.execPath, [join(souls, 'v2/tools/dev/engine-build.mjs'), '--env'], { cwd: souls, encoding: 'utf8' });
  const pkg = /^V2_REPLICA_PKG=(.+)$/m.exec(r.stdout ?? '')?.[1];
  if (r.status !== 0 || !pkg) throw new Error(`the engine build failed: ${String(r.stderr).slice(-1000)}`);
  return pkg;
}

async function main(argv) {
  const opt = (name) => { const i = argv.indexOf(name); return i < 0 ? null : argv[i + 1]; };
  if (!process.env.SOULS_CHECKOUT) throw new Error('SOULS_CHECKOUT=<a soulsimulation/soulsimulation checkout> names the kinds and the maps');
  const souls = resolve(process.env.SOULS_CHECKOUT);
  const commit = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: souls, encoding: 'utf8' }).stdout.trim();
  const kinds = kindsReport(souls);
  let worlds = null, misses = [];
  if (opt('--rows')) {
    const pkg = replicaPkg(souls);
    worlds = {};
    for (const w of ['eden', 'mars', 'hamlet']) {
      const home = join(resolve(opt('--rows')), w, 'searcher', '.souls');
      if (existsSync(home)) worlds[w] = worldReport(await copyRows(home, pkg));
    }
  }
  if (opt('--misses')) misses = missesReport(printedMisses(readFileSync(opt('--misses'), 'utf8')));
  const report = {
    schema: 'souls-names-kinds-report/1', at: new Date().toISOString().slice(0, 10), souls: commit,
    headline: {
      namingMisses: misses.filter((m) => m.naming).length, misses: misses.length,
      kindsNeedingPart: kinds.filter((k) => k.needsPart).length, kindsLackingOtherName: kinds.filter((k) => k.otherName).length, kinds: kinds.length,
    },
    order: {
      // #6449's worked examples: the three most placed kinds with a part a card must name.
      workedExamples: kinds.filter((k) => k.needsPart).slice(0, 3).map((k) => k.kind),
      // #6460: every placed kind that lacks an other name or needs a part named, most placed first.
      cards: kinds.filter((k) => k.otherName || k.needsPart).map((k) => k.kind),
    },
    misses, worlds, kinds,
  };
  if (opt('--write')) writeFileSync(opt('--write'), JSON.stringify(report, null, 1) + '\n');
  console.log(argv.includes('--table') ? table(report) : JSON.stringify(report.headline));
}

if (isMain(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(String(e?.stack ?? e)); process.exit(1); });
