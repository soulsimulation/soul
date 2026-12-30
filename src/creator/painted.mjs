// What of a thing the page paints. `recolor <id> '#rrggbb' --part <part>` takes a part by name, and the world keeps any
// name (`edit.tint-malformed` is only for a row that does not read), so a part the thing has not was answered ok while
// nobody saw a change. Here such a name is refused before anything is sent, with the names that do work.
//
//   library   a kind of the library is drawn by the page's own picture of it, whose parts can be named otherwise than its
//             entry's: PAINTED lists those, measured by building each kind's picture with and without each part's colour.
//   entry     every other kind (a creator's own too) by its entry: its palette's names, its shapes' tints and roles.
//   unknown   a kind with no entry held here, or whose look is an uploaded model: any name passes.
//   walls     a building's storeys are `level-0`, `level-1` and on: `walls` (or `wall`) is every one of them, those its kind
//             comes with and those it has more of (an imported house can have six); a storey it has not is refused. The
//             slabs over them, `slab-1` and on, are counted the same way.

import { F_TINT, times, WHOLE, wholeRows } from './recolor.mjs';
import { LIST_MOST } from './genesis.mjs';
import { colourSaid } from './said.mjs';

const NAME = /^[a-z][a-z0-9_-]{0,63}$/, LEVEL = /^level-\d$/, SLAB = /^slab-\d$/;
/** `<kind> <part> <part> ...`: the library's kinds whose painted parts are not the ones their entries name. */
const PAINTED = new Map(`
eden:apple flesh leaf skin stem
eden:arcade_cabinet dark iron marquee paint panel red screen
eden:armchair fabric wood
eden:balloon basket burner env rim rope stripe
eden:barn level-0 roof slab-1
eden:barrel iron wood
eden:bathtub brass chrome fill inside porcelain water
eden:bed frame linen quilt
eden:bin band body lid rubbish
eden:bird_table roof seed wood
eden:birdbath stone water
eden:blind_window blind cloth cloth2 cord frame glass plaster rod valve
eden:bollard_light lamp post
eden:book cover ink pages
eden:bookcase b0 b1 b2 b3 b4 b5 back gilt vase wood
eden:bookshelf wood
eden:bowl glaze
eden:bugbot
eden:cabin level-0 roof slab-1
eden:campfire ash flame flame2 log seatlog stone valve
eden:car_lift arm base cap control post stripe
eden:chair cushion wood
eden:chapel level-0 roof slab-1
eden:chess_table black dark light seat white wood
eden:church level-0 roof slab-1
eden:coffee_mug coffee glaze grounds
eden:cottage level-0 roof slab-1
eden:counter brass cab door top
eden:crate band fruit fruit2 wood
eden:cup bag glaze inside stain string tag tea
eden:curtained_window blind cloth cloth2 cord curtain-l curtain-r frame glass plaster rod valve
eden:dartboard board bull dart ring wood
eden:desk handle legs top
eden:desk_lamp bulb light metal shade
eden:display_case body g0 g1 g2 glass shelf stone
eden:door bolt brass door frame glass key leaf thumb trim
eden:dresser brass front wood
eden:drinking_fountain bowl brass stone water
eden:drum_kit brass chrome head seat shell
eden:firewood log log2 post roof
eden:flagpole base flag gold pole
eden:floor_lamp metal shade
eden:flower_bed leaf soil stone
eden:flute_stand ink paper stand
eden:fridge body chrome gap
eden:gold_seam_station ceramic crack gold wood
eden:greenhouse level-0 roof
eden:hall level-0 roof slab-1
eden:hammock cloth rope stripe wood
eden:harvest_basket band fruit wicker
eden:hearth flame log stone
eden:house level-0 level-1 roof slab-1 slab-2
eden:jukebox dark dial grille trim valve wood
eden:kettle dark shell steel switch
eden:lamp_post glow iron
eden:laundry_line c1 c2 c3 c4 line post
eden:lectern page wood
eden:letter flap paper seal stamp
eden:lighthouse level-0 level-1 level-2 level-3 level-4 roof slab-1 slab-2 slab-3 slab-4 slab-5
eden:litter bottle can can2 paper wrapper
eden:loaf crust cut
eden:locomotive brass frame glass iron lamp paint roof seat smoke
eden:long_table legs top
eden:lost_and_found b0 b1 back letters sign wood
eden:market_stall awning basket crate fruit stripe table veg wood
eden:mosaic_board wood
eden:notebook_stand page wood
eden:notice_board frame note1 note2 post roof
eden:office_chair chrome iron pad
eden:office_desk body case dark iron pad screen top
eden:open_bus glass lamp paint roof seat sign stripe tyre
eden:open_sign board flip kit-face post valve
eden:parasol_table canopy chair metal pole top
eden:pavilion level-0 roof
eden:pew cushion wood
eden:picnic_table dark wood
eden:picture_frame frame
eden:pool_table ball ball2 cue felt pocket rail wood
eden:postbox base paint plate slot trim
eden:poster cap pillar
eden:poster_wall board post roof
eden:potted_plant bloom leaf pot soil stem
eden:radio cloth dark dial face jewel knob mark needle shelf tick tuner valve wood
eden:record_player dark metal tuner valve wood
eden:round_table legs top
eden:roundhouse level-0 roof slab-1
eden:rug border field
eden:sack cloth cloth2 tie
eden:sailboat deck hull jib mast sail
eden:sandpit bucket sand spade wood
eden:screen frame leg
eden:shed level-0 roof slab-1
eden:shop level-0 level-1 roof slab-1 slab-2
eden:shop_counter beer body brass cake chrome glass machine panel screen tap till top
eden:signup_sheet board frame
eden:sink basin cab door metal top water
eden:sofa fabric pillow wood
eden:speaker box cone lamp stand
eden:stair_flight level-0
eden:stool seat wood
eden:stove brass door iron plate top
eden:street_cabinet door inside iron pad paint plate
eden:string_lights bulb bulb2 off valve wire wood
eden:table legs top
eden:television frame knob screen wood
eden:toilet chrome porcelain seat
eden:tower level-0 level-1 level-2 roof slab-1 slab-2 slab-3
eden:townhouse level-0 level-1 level-2 roof slab-1 slab-2 slab-3
eden:toy_blocks blue green red yellow
eden:tram_stop bench edge frame glass lamp paving roof sign
eden:trough stone water
eden:twinkle_lights
eden:wall_board black chalk cork frame note paper white
eden:washbasin chrome frame inside mirror porcelain
eden:watering_can dark metal water
eden:window bloom box door frame glass leaf sill
eden:workbench board legs metal top
mars:generator engine frame iron lamp paint panel
mars:rack_upright brace upright
mars:stair_flight level-0
`.trim().split('\n').map((l) => { const [kind, ...names] = l.split(' '); return [kind, names]; }));
/** soulsimulation/soulsimulation#12090: what of a house the page paints by name from release `PARTS_FROM` on, each exactly that colour and
 *  nothing else of the house; its doors are things of their own. `LACKS`: which of them a kind has not (measured over every kind's picture). */
export const PARTS_FROM = [0, 206];
const HOUSE = ['outer-walls', 'inner-walls', 'floor', 'roof', 'trim', 'shutters', 'base'], SHUTTERS = ['shutters'];
const LACKS = { 'eden:greenhouse': ['inner-walls', 'shutters'], 'eden:pavilion': ['outer-walls', 'inner-walls', 'shutters'],
  ...Object.fromEntries(['chapel', 'church', 'lighthouse', 'roundhouse', 'tower', 'townhouse'].map((k) => [`eden:${k}`, SHUTTERS])) };
/** A house's parts by name, or none for what is no house. */
export function houseParts(kind) {
  const k = plainOf(kind), listed = PAINTED.get(k);
  return listed?.includes('level-0') && listed.includes('roof') ? HOUSE.filter((p) => !LACKS[k]?.includes(p)) : [];
}
/** The names a creator uses for them. */
const MEANT = { wall: 'outer-walls', walls: 'outer-walls', frame: 'trim', frames: 'trim', floors: 'floor', shutter: 'shutters' };
/** Whether a page of `release` paints a house by its parts: true, false, or null when the world did not say its release. */
export function byParts(release) {
  const at = /^(\d+)\.(\d+)/.exec(release ?? '')?.slice(1).map(Number);
  return at ? at[0] > PARTS_FROM[0] || (at[0] === PARTS_FROM[0] && at[1] >= PARTS_FROM[1]) : null;
}
/** Whether `req` gives something a colour: only then is the world asked for its release. */
export function colours(req) {
  const w = req?.world;
  return ['recolor', 'colors', 'colour', 'shade'].some((k) => w?.[k] !== undefined) || (Array.isArray(req?.ops) && req.ops.some((o) => o?.colour !== undefined || (o?.op === 'set' && Number(o.field) === F_TINT)));
}
/** Kinds the whole colour does not change: only their parts, or nothing. */
const NOT_WHOLE = new Set(['eden:garment', 'eden:shore']);

/** Field 23, a thing's scale, parts per million of its kind's own size: the page draws it so, and the world scales by it what it reads in
 *  the kind's record. The thing's own boxes and places are written as large beside it (`vary.mjs` `sizeOps`), so it is not set alone. An import
 *  keeps the one its things came with, their boxes too (`bringsSize`: field 1, where a thing came from). */
export const F_SCALE = 23;
const F_ORIGIN = 1;
export const NO_SIZE = 'field 23 alone leaves a thing\'s boxes and its seats as they were: `god make --name mine:<name> --like <id> --height <metres> --instead <id>` makes it that high, all of it together. Nothing changed';
const plainOf = (kind) => String(kind ?? '').split('@')[0];
const refused = (code, detail, more = {}) => ({ ok: false, code, detail, ...more });

/** The parts of `kind` the page paints by name, or null when that is not known here. `entry`: the kind's record. */
export function partsOf(kind, entry) {
  const listed = PAINTED.get(plainOf(kind));
  if (listed) return listed;
  const g = entry?.geometry, looks = entry?.looks, own = Array.isArray(g?.parts) && g.parts.length ? g.parts : looks?.shape?.shapes;
  if (!Array.isArray(own) || !own.length || /^upload:/.test(String(looks?.model ?? ''))) return null;
  const names = [...Object.keys(g?.palette ?? {}), ...Object.keys(looks?.shape?.palette ?? {}), ...own.flatMap((s) => [s?.tint, own === g?.parts ? null : s?.role])];
  return [...new Set(names.filter((n) => typeof n === 'string').map((n) => n.toLowerCase()).filter((n) => NAME.test(n)))].sort();
}

/** The parts' names as a creator is told them: a building's storeys also as `walls`. */
const told = (parts) => (parts.some((p) => LEVEL.test(p)) ? ['walls', ...parts] : parts);

/** Whether `ops` itself places `node` as a thing brought from another world, with its origin: its size comes with it. */
const bringsSize = (ops, node) => ops.some((o) => o?.op === 'place' && o.name !== undefined && o.name === node && o.fields?.[F_ORIGIN] !== undefined);

/** `ops` with every colour set on a part made one the page paints: `{ ops }`, or the refusal of the first that is none.
 *  `kindOf(node)`: a thing's kind; `storeysOf(node)`: how many floors it has in the copy; `heldOf(node)`: the tint it has now, whose rows are not asked about again; `entryOf(kind)`:
 *  its record, when held here. `release`: the world's, when it said one: from `PARTS_FROM` on a colour for a house is one for its outer walls (`--part all`: all of it);
 *  an older page paints it as one, which `plainer` says. `tint`: the rows one house alone is left with. A new size is refused whole (`set.size`), except on what this very edit brings from another world, and in an edit that `resizes` (`vary.mjs` `--size`). A set's own `shade` (`vary.mjs`), 0 to 1, darkens all a house has and is taken off it. Only sets are read:
 *  a place or a copy brings what the thing had. A refusal's `op` is the one it is for: of a thing this edit places, its place. */
export function paintedOps(ops, { kindOf, storeysOf = () => 0, heldOf = () => null, entryOf = () => null, resizes = false, release }) {
  const sized = !resizes && Array.isArray(ops) ? ops.findIndex((o) => o?.op === 'set' && Number(o.field) === F_SCALE && !bringsSize(ops, o.node)) : -1;
  if (sized >= 0) return refused('set.size', NO_SIZE, { op: sized });
  if (!Array.isArray(ops) || !ops.some((o) => o?.op === 'set' && Number(o.field) === F_TINT && Array.isArray(o.value))) return { ops };
  const out = [], parted = byParts(release), from = PARTS_FROM.join('.'), runs = parted === null ? 'This world did not say its release' : `This world runs release ${/^[\d.]+/.exec(release)[0]}`;
  let plainer, tint;
  for (const [k, asked] of ops.entries()) {
    const { shade, ...o } = asked ?? {};
    if (o.op !== 'set' || Number(o.field) !== F_TINT || !Array.isArray(o.value)) { out.push(asked); continue; }
    const put = typeof o.node === 'number' ? ops.findIndex((p) => p?.op === 'place' && p.name === o.node) : -1, op = put < 0 ? k : put;
    const kind = kindOf(o.node), called = `${plainOf(kind)}${put < 0 ? ` (${o.node})` : ''}`, own = kind ? partsOf(kind, entryOf(plainOf(kind))) : null;
    if (!own) { out.push(o); continue; }
    const was = heldOf(o.node), held = new Set((Array.isArray(was) ? was : []).map((r) => JSON.stringify(r)));
    const its = own.filter((p) => LEVEL.test(p)), levels = its.length ? Array.from({ length: Math.min(10, Math.max(its.length, storeysOf(o.node))) }, (_, k) => `level-${k}`) : [];
    const slabs = own.filter((p) => SLAB.test(p)), more = slabs.length ? Array.from({ length: Math.max(0, levels.length - its.length) }, (_, k) => `slab-${slabs.length + k + 1}`) : [];
    const parts = [...levels, ...own.filter((p) => !LEVEL.test(p)), ...more], rows = new Map(), walls = [];
    const house = houseParts(kind), names = house.length && parted ? [...house, ...parts.filter((p) => !house.includes(p))] : told(parts);
    // what it has first, then what is new, which takes the place of what it replaces, however the rows were sorted
    const isHeld = (r) => !Array.isArray(r) || typeof r[0] !== 'string' || held.has(JSON.stringify(r)), given = house.length ? [...o.value.filter(isHeld), ...o.value.filter((r) => !isHeld(r))] : o.value;
    for (const r of given) {
      if (!Array.isArray(r) || typeof r[0] !== 'string' || held.has(JSON.stringify(r))) { rows.set(r?.[0], r); continue; }
      let name = r[0].startsWith('part:') ? r[0].slice(5) : null;
      if (house.length) {
        // all of it: nothing it had shows through
        if (name === 'all') { for (const h of was ?? []) rows.delete(h[0]); rows.set(WHOLE, [WHOLE, r[1]]); continue; }
        // "a red cottage" is one with red walls
        const meant = name === null ? 'outer-walls' : MEANT[name] ?? name, is = house.includes(meant);
        if (is && parted) {
          rows.set(`part:${meant}`, [`part:${meant}`, r[1]]);
          // what it had on the whole, or on a storey, would mix into the new walls
          if (meant === 'outer-walls') for (const h of was ?? []) if (h[0] === WHOLE || LEVEL.test(String(h[0]).slice(5))) rows.delete(h[0]);
          continue;
        }
        if (is && name === null) plainer = `${runs}; a page from before ${from} paints a house as one, so its frames, roof and floors take the colour too. From ${from} on it is the outer walls, and each part by its name.`;
        else if (is && !parts.includes(meant) && !['wall', 'walls'].includes(name)) {
          if (parted === false) return refused('recolor.no-part', `${called} takes a colour on ${meant} from release ${from} on, and this world runs ${/^[\d.]+/.exec(release)[0]}, whose page paints ${told(parts).join(', ')}; nothing changed`, { op, names: told(parts) });
          plainer = `${runs}: a page from before ${from} does not paint the ${meant} of a house by itself, and shows no change.`;
          rows.set(`part:${meant}`, [`part:${meant}`, r[1]]); continue;
        } else if (is && parts.includes(meant)) name = meant;
        if (/^doors?$/.test(name ?? '')) return refused('recolor.no-part', `the doors of ${called} are things of their own: select --kind eden:door --in ${put < 0 ? o.node : '<its id>'} --recolor <colour>. By name it has ${names.join(', ')}; nothing changed`, { op, names });
      }
      if (r[0] === WHOLE && NOT_WHOLE.has(plainOf(kind))) return refused('recolor.no-part', `${called} is not painted as a whole${parts.length ? `: name its part, ${parts.join(', ')}` : ', and has no part that is'}; nothing changed`, { op, names: parts });
      if (name === null || parts.includes(name)) { rows.set(r[0], r); continue; }
      if (levels.length && (name === 'wall' || name === 'walls')) { walls.push(...levels.map((l) => [`part:${l}`, r[1]])); continue; }
      return refused('recolor.no-part', `${called} has no part ${name} that can be painted${parts.length ? `; it has ${names.join(', ')}` : ', only the whole of it: leave --part out'}; nothing changed`, { op, names });
    }
    for (const r of walls) rows.set(r[0], r);
    if (shade !== undefined) { // over all of it: the page lays the whole's colour on what has none of its own, and a part named is exactly its own
      for (const p of house) { const r = rows.get(`part:${p}`); if (r) rows.set(r[0], [r[0], times(Number(r[1]), shade)]); }
      rows.set(WHOLE, [WHOLE, times(Number(rows.get(WHOLE)?.[1] ?? 0xffffff), shade)]);
    }
    if (house.length && ops.length === 1) tint = [...rows.values()];
    out.push({ ...o, value: [...rows.values()].sort((a, b) => (a[0] === WHOLE ? -1 : b[0] === WHOLE ? 1 : a[0] < b[0] ? -1 : 1)) });
  }
  return { ops: out, ...(plainer ? { plainer } : {}), ...(tint ? { tint } : {}) };
}

/** soulsimulation/soulsimulation#11608: `ops` with the colours asked for with each thing they place (its own `colour`, else `all`:
 *  `[[part or null, '#rrggbb'], ...]`) set on it in the same edit, after all of them. A colour for the whole is one for each part
 *  the page paints of it, as `recolor` gives it. `entryOf(kind)`: the kind's record. */
export function painting(ops, all, entryOf) {
  let free = Math.max(0, ...ops.map((o) => (o?.op === 'place' && Number.isInteger(o.name) ? o.name : 0)));
  let wrong;
  const sets = [], out = ops.map((o) => {
    if (o?.op !== 'place') return o;
    const { colour = all, ...op } = o;
    if (!colour) return op;
    // a batch's own line says it as a word: `"colour": "red"`
    const said = typeof colour === 'string' ? colourSaid(colour)?.text.split('=') : null, list = Array.isArray(colour) ? colour : said ? [said.length > 1 ? said : [null, said[0]]] : null;
    if (!list) { wrong ??= colour; return op; }
    const name = op.name ?? ++free, entry = entryOf(op.kind), rows = new Map();
    for (const [part, c] of list) {
      const rgb = parseInt(c.replace('#', ''), 16);
      for (const r of part === null ? (entry && wholeRows(entry, partsOf(plainOf(entry.kind), entry), rgb)) ?? [[WHOLE, rgb]] : [[`part:${part}`, rgb]]) rows.set(r[0], r);
    }
    sets.push({ op: 'set', node: name, field: F_TINT, value: [...rows.values()] });
    return { ...op, name };
  });
  if (wrong !== undefined) return refused('place.flag', `${JSON.stringify(wrong)} is no colour: '#rrggbb', or a plain name (red, dark green). Nothing placed`);
  if (all && !sets.length) return refused('place.flag', '--colour colours a thing that is placed: `recolor <id> <colour>` one that stands. Nothing changed');
  // more than one edit holds goes as several (many-edits.mjs)
  if (out.length + sets.length > LIST_MOST) return refused('edit.too-many-operations', `${sets.length} things with a colour each are ${out.length + sets.length} operations: at most ${LIST_MOST} at once; nothing placed`);
  return { ops: [...out, ...sets] };
}
