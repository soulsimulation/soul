// The world's weather, sky and lightning as a creator's edit (#3695, today's `weather`, `sky` and `strike`): each verb
// is plain sets on the world's own node (`replica::sky`), made here from the daemon's copy and sent as any edit is, so
// it is checked, recorded and refused as any edit is. The world writes E6's weather event and the weather's timer after
// the batch commits (`worldd` `put_weather`, `sim::edit::weather`); the page draws the sky palette and the strike.
//
//   weather [--kind clear|cloudy|rain|wind|fog|storm] [--clouds 0..1] [--rain 0..1] [--wind 0..1] [--fog 0..1]
//           [--minutes 5..360 | --until changed] | --clear       the world's own weather again
//   sky --palette <name>              and colours of its own, as numbers (`mood.mjs`); `ground` has them too
//   ground --palette <name>           what the whole open ground is made of (souls#8148, `replica::ground_palette`):
//                                     grass, desert, snow, ...; a named area's own ground cover keeps drawing over it
//   strike <x,z | id>                 metres on the open ground, or a place or thing (its outline's middle, or its spot)
//   time <HH:MM | live>               the hour the page draws the sky at, for a staged scene; the world's clock, its
//                                     Souls' clocks and calendars never change (world time never stops or slows)
//   arrival <place> | --clear         where new Souls arrive (#5006, `replica::arrival`): a place of the world, by its id
//                                     or its facts id; births ring round its middle from the next one, with no restart
//
// A refusal is by name, with what was wrong, before anything is sent. Levels are today's 0 to 1 and E6's 0 to 100.

import { allFields, childrenOf, heldRecord, idText } from '../brief/copy.mjs';
import GROUND_LIST from '../../content/ground/palettes.json' with { type: 'json' };
import SKY_LIST from '../../content/sky/palettes.json' with { type: 'json' };
import { F_FOG, F_GROUND_COLOURS, OWN_GROUND, OWN_SKY, colourOf, givesGround, givesSky, groundRows, moodOps, moodSaid } from './mood.mjs';

/** E6's fields on the world node (`v2/crates/replica/src/sky.rs`). */
export const SKY = { DAY_S: 60, WEATHER_UNTIL: 65, PALETTE: 89, HOUR: 91, STRIKE: 69, WEATHER: 75, CLOUD: 76, RAIN: 77, WIND: 78, WEATHER_NEXT: 79 };
/** N1's fields on the open ground and its places (`v2/tools/import-eden`): an origin (the facts' id), an outline, a
 *  line, the tile size and the tiles. */
const ORIGIN = 1, OUTLINE = 11, LINE = 16, TILE_SIZE = 24, TILES = 25;
/** Where new Souls arrive, on the world's root (`replica::arrival::F_ARRIVAL`): a place's id, or `[]` for none. */
export const ARRIVAL = 92;
/** E6's kinds and each one's cloud, rain and wind (`sim::daylight`). */
export const KINDS = { clear: [10, 0, 10], cloudy: [75, 0, 20], rain: [90, 60, 30], wind: [30, 0, 70], fog: [60, 0, 5], storm: [100, 90, 80] };
/** The sky's palettes on offer, stored as `souls:<name>`: those the page draws a sky of their own for (carried from
 *  soulsimulation's `content/sky/palettes.json`, where a test asks that of each; soulsimulation/soulsimulation#11318). */
export const PALETTES = [...SKY_LIST];
/** Names that mean an hour, and the hour each is: a real-time world's sun rises near 06:00 and sets near 18:00 all
 *  year. Some were palettes once, and drew no colour. */
export const SKY_HOURS = { dawn: '06:00', sunrise: '06:15', morning: '08:00', noon: '12:00', day: '14:00', 'golden-hour': '17:15', sunset: '18:00', dusk: '18:45', evening: '18:45', twilight: '19:00', night: '22:00', midnight: '00:00' };
/** The open ground's palette (`replica::ground_palette::F_GROUND_PALETTE`), `souls:<name>`, and the names: the one list
 *  the world checks a set by and the page draws (carried from soulsimulation's `content/ground/palettes.json`). */
export const GROUND_PALETTE = 103;
export const GROUND_PALETTES = [...GROUND_LIST];
const MINUTE_US = 60_000_000;
/** The end of a weather that holds until its creator sets another: a world time no world comes to (285 years). */
export const UNTIL_CHANGED = 9_000_000_000_000_000;
/** How soon a weather that is given back ends: long enough for the edit to reach the world before it. */
const CLEAR_US = 15_000_000;

const no = (code, detail) => ({ ok: false, code, detail });

const WHOLE = new WeakMap(); // a held record → itself with the fields held apart read into its field 6
/** Every node record of the copy, from its roots down: `{ id, m }`, `m` the decoded record. */
function* records(copy) {
  const todo = Object.values(JSON.parse(copy.roots()));
  const seen = new Set();
  while (todo.length) {
    const hash = todo.pop();
    if (seen.has(hash)) continue;
    seen.add(hash);
    const held = heldRecord(copy, hash);
    if (!held) continue;
    // souls#6687: a node's fields held apart (key 0) are read into its field 6, for every reader below; into a map of its
    // own, the held record being every reader's.
    let m = WHOLE.get(held) ?? held;
    if (m === held && held.has(0)) {
      const f = allFields(copy, held);
      m = new Map(held).set(6, f);
      // kept with the held record, but not the open ground's (megabytes), nor one with a field still to come
      if (held.get(0).every(([n]) => Number(n) !== TILES && f.has(n))) WHOLE.set(held, m);
    }
    yield { id: idText(m.get(1)), m };
    todo.push(...childrenOf(copy, m, (h) => heldRecord(copy, h)));
  }
}

const fieldsOf = (m) => (m.get(6) instanceof Map ? m.get(6) : new Map());

/** The world's own node (the one holding E6's calendar) and the open ground (the one holding tiles), from the copy. */
export function worldOf(copy) {
  let world = null, ground = null, root = null;
  const nodes = new Map();
  for (const r of records(copy)) {
    nodes.set(r.id, r.m);
    if (!root && !r.m.has(3)) root = r.id;
    const f = fieldsOf(r.m);
    if (!world && f.has(SKY.DAY_S)) world = { id: r.id, fields: f };
    if (!ground && f.has(TILES)) ground = { id: r.id, fields: f };
  }
  return { world, ground, nodes, root };
}

const level = (v, name) => {
  if (v === undefined) return undefined;
  const x = Number(v);
  return Number.isFinite(x) && x >= 0 && x <= 1 ? Math.round(x * 100) : no('weather.level', `--${name} is 0 to 1, not ${v}`);
};

/** The sets a weather makes, at world time `now` (µs), on `world`; or a refusal. */
export function weatherOps(world, a, now) {
  if (!world) return no('weather.no-sky', 'this world\'s node has no sky');
  if (now === null || now === undefined) return no('weather.no-clock', 'the copy has no clock yet: run status until connected is true');
  const set = (field, value) => ({ op: 'set', node: world.id, field, value });
  if (a.clear) {
    if (['kind', 'clouds', 'rain', 'wind', 'fog', 'minutes', 'until', 'at'].some((k) => a[k] !== undefined)) return no('weather.clear', 'weather --clear gives the world its own weather back: give nothing beside it');
    if (!(num(world.fields.get(SKY.WEATHER_UNTIL)) > now)) return no('weather.none', 'the weather is the world\'s own already');
    // a weather ends, it is not taken off (`sim::edit::weather`): what is there now ends at once, and the world's own follows
    const same = [SKY.WEATHER, SKY.CLOUD, SKY.RAIN, SKY.WIND].map((f) => set(f, num(world.fields.get(f))));
    return { ops: [...same, set(SKY.WEATHER_UNTIL, now + CLEAR_US)], says: 'the world\'s own weather comes back in a quarter of a minute' };
  }
  const kind = a.kind === undefined ? String(world.fields.get(SKY.WEATHER) ?? 'souls:clear').replace(/^souls:/, '') : String(a.kind);
  if (!KINDS[kind]) return no('weather.kind-unknown', `--kind is one of ${Object.keys(KINDS).join(', ')}, not ${kind}${kind === 'snow' ? '. No snow falls here yet: ground --palette snow lays it' : ''}`);
  if (a.at !== undefined) return no('weather.whole-world', 'weather is the whole world\'s: it falls on every place alike, and none can have its own yet. Without --at it is set for all');
  const given = [level(a.clouds, 'clouds'), level(a.rain, 'rain'), level(a.wind, 'wind')];
  const fog = level(a.fog, 'fog'), bad = [...given, fog].find((g) => g?.ok === false);
  if (bad) return bad;
  if (a.kind === undefined && a.until === undefined && [...given, fog].every((g) => g === undefined)) return no('weather.nothing', 'give --kind, --clouds, --rain, --wind or --fog');
  if (a.until !== undefined && (a.until !== 'changed' || a.minutes !== undefined)) return no('weather.until', a.until === 'changed' ? '--minutes or --until changed, not both' : `--until changed holds it until you set another; for a time, --minutes 5..360, not --until ${a.until}`);
  const minutes = a.minutes === undefined ? 60 : Number(a.minutes);
  if (!(minutes >= 5 && minutes <= 360)) return no('weather.minutes', `--minutes is 5 to 360 world minutes, not ${a.minutes}; --until changed holds it until you set another`);
  // what is not named stays: the levels, and the fog, of the weather there is; a kind asked for comes with its own
  const f = world.fields, stays = a.kind === undefined ? [SKY.CLOUD, SKY.RAIN, SKY.WIND].map((k) => num(f.get(k))) : [];
  const levels = KINDS[kind].map((l, i) => given[i] ?? stays[i] ?? l);
  const until = a.until === 'changed' ? UNTIL_CHANGED : now + Math.round(minutes * MINUTE_US);
  const [was, end] = f.get(F_FOG) ?? [], held = a.kind === undefined && num(was) > 0 && num(end) === num(f.get(SKY.WEATHER_NEXT)) ? num(was) : undefined;
  // every weather that stays has the same end, so a fog that is past would come back with this one: it is taken off
  const haze = fog ?? held, fogs = haze !== undefined ? [set(F_FOG, [haze, until])] : was === undefined ? [] : [set(F_FOG, [])];
  return {
    ops: [set(SKY.WEATHER, `souls:${kind}`), set(SKY.CLOUD, levels[0]), set(SKY.RAIN, levels[1]), set(SKY.WIND, levels[2]), set(SKY.WEATHER_UNTIL, until), ...fogs],
    says: `${kind}: clouds ${levels[0]}%, rain ${levels[1]}%, wind ${levels[2]}%${haze === undefined ? '' : `, fog ${haze}%`} ${a.until === 'changed' ? 'until you change it' : `for ${minutes} world minutes`}`,
  };
}

/** The set a sky palette makes; or a refusal. */
export function skyOps(world, a) {
  if (!world) return no('sky.no-sky', 'this world\'s node has no sky');
  if (a.sun !== undefined && colourOf(a.sun) === null) return no('sky.sun-follows-time', 'a palette moves no sun. Which hour the sky and its light are shown at is another command: time <HH:MM> (time 14:00 is day), for everybody who watches; time live gives the world\'s own hour back. World time never stops');
  const p = a.palette === undefined ? undefined : String(a.palette).replace(/^souls:/, '');
  const own = givesSky(a) ? moodOps(world, a) : null;
  if (own?.ok === false || (own && !p)) return own;
  if (!p) return no('sky.palette', `sky --palette <name>: ${PALETTES.join(', ')}; ${OWN_SKY}${moodSaid(world.fields) ? `. Now of its own: ${moodSaid(world.fields)}` : ''}`);
  if (Object.hasOwn(SKY_HOURS, p)) return no('sky.palette-hour', `${p} is an hour, no colour of the sky: time ${SKY_HOURS[p]} shows the sky at it, for everybody who watches`);
  if (!PALETTES.includes(p)) return no('sky.palette-unknown', `${p} is not a palette: ${PALETTES.join(', ')}; ${OWN_SKY}`);
  return { ops: [{ op: 'set', node: world.id, field: SKY.PALETTE, value: `souls:${p}` }, ...(own?.ops ?? [])], says: `the sky's palette is ${p}${own ? `, ${own.says}` : ''}. It moves no sun and lights no night: time 14:00 shows day and time 22:00 night, for everybody who watches` };
}

/** The set a ground palette makes on the open ground, for the whole world (souls#8148); or a refusal. The world checks
 *  it too (`edit.ground-palette-unknown`), and an undo takes it back. */
export function groundOps(ground, a) {
  if (!ground) return no('ground.no-ground', 'this world has no open ground (no tiles) to colour');
  const p = a.palette === undefined ? undefined : String(a.palette).replace(/^souls:/, '');
  const now = String(ground.fields.get(GROUND_PALETTE) ?? '').replace(/^souls:/, '') || 'none (the default)';
  const own = givesGround(a) ? groundRows(ground.fields.get(F_GROUND_COLOURS), a) : null;
  if (own?.ok === false) return own;
  const colours = own ? [{ op: 'set', node: ground.id, field: F_GROUND_COLOURS, value: own.rows }] : [];
  if (own && !p) return { ops: colours, says: `the ground has ${own.says}` };
  if (!p) return no('ground.palette', `ground --palette <name>: ${GROUND_PALETTES.join(', ')} (now ${now}); ${OWN_GROUND}`);
  if (!GROUND_PALETTES.includes(p)) return no('ground.palette-unknown', `${p} is not a ground palette: ${GROUND_PALETTES.join(', ')}; ${OWN_GROUND}`);
  return { ops: [{ op: 'set', node: ground.id, field: GROUND_PALETTE, value: `souls:${p}` }, ...colours], says: `the ground is ${p}${own ? `, with ${own.says}` : ''}` };
}

/** The set a staged hour makes (`replica::sky::F_SKY_HOUR`): µs after local midnight the page draws the sky at, or
 *  `souls:live` for the world's own time; or a refusal. Display only: nothing in the world reads it. */
export function hourOps(world, a) {
  if (!world) return no('time.no-sky', 'this world\'s node has no sky');
  if (a.speed !== undefined || a.pause !== undefined) return no('time.never-stops', 'world time never stops or changes speed: stage the hour shown with time <HH:MM>');
  const h = String(a.hour ?? '');
  if (h === 'live') return { ops: [{ op: 'set', node: world.id, field: SKY.HOUR, value: 'souls:live' }], says: 'the sky shows the world\'s own time' };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(h)) return no('time.form', `time <HH:MM | live>, not ${h || 'nothing'}`);
  const us = (Number(h.slice(0, 2)) * 60 + Number(h.slice(3))) * MINUTE_US;
  // soulsimulation/soulsimulation#11318: a world may still have an hour's name for a palette, by which a page lights its lamps
  const old = /^souls:(night|midnight|dusk|dawn|twilight|sunset)$/.exec(String(world.fields?.get(SKY.PALETTE) ?? ''))?.[1];
  return { ops: [{ op: 'set', node: world.id, field: SKY.HOUR, value: us }], says: `the sky is shown at ${h}; the world's clock is unchanged${old ? `. Its sky palette is still ${old}, which keeps its lamps lit by day: sky --palette clear-day puts them out` : ''}` };
}

const num = (v) => (typeof v === 'bigint' ? Number(v) : v);

/** Where `at` names, in mm on the open ground: `x,z` metres, or a node's outline middle or spot. */
function pointOf(at, nodes) {
  const xz = /^(-?\d+(\.\d+)?),(-?\d+(\.\d+)?)$/.exec(String(at ?? '').trim());
  if (xz) return [Math.round(Number(xz[1]) * 1000), Math.round(Number(xz[3]) * 1000)];
  const m = nodes.get(String(at ?? ''));
  if (!m) return null;
  const ring = fieldsOf(m).get(OUTLINE);
  if (Array.isArray(ring) && ring.length) {
    const sum = ring.reduce((s, p) => [s[0] + num(p[0]), s[1] + num(p[1])], [0, 0]);
    return [Math.round(sum[0] / ring.length), Math.round(sum[1] / ring.length)];
  }
  const pos = m.get(7) instanceof Map ? m.get(7).get(2) : null; // the pose's position, µm
  return Array.isArray(pos) ? [Math.round(num(pos[0]) / 1000), Math.round(num(pos[2]) / 1000)] : null;
}

/** Whether (x, z) mm is on one of the open ground's tiles. */
function onGround(ground, [x, z]) {
  if (!ground) return true;
  const size = num(ground.fields.get(TILE_SIZE)), tiles = ground.fields.get(TILES);
  if (!size || !Array.isArray(tiles)) return true;
  const tx = Math.floor(x / size), tz = Math.floor(z / size);
  return tiles.some((t) => num(t[0]) === tx && num(t[1]) === tz);
}

/** The set a lightning strike at `at` makes at world time `now`; or a refusal. */
export function strikeOps({ world, ground, nodes }, a, now) {
  if (!world) return no('strike.no-sky', 'this world\'s node has no sky');
  if (now === null || now === undefined) return no('strike.no-clock', 'the copy has no clock yet: run status until connected is true');
  const p = pointOf(a.at, nodes);
  if (!p) return no('strike.where', `strike <x,z in metres | an id describe lists>, not ${a.at ?? 'nothing'}`);
  if (!onGround(ground, p)) return no('strike.off-the-ground', `${p[0] / 1000}, ${p[1] / 1000} is off the world's ground`);
  return { ops: [{ op: 'set', node: world.id, field: SKY.STRIKE, value: [p[0], p[1], now] }], says: `lightning strikes ${p[0] / 1000}, ${p[1] / 1000}` };
}

/** The middle of the box round a place's outline (or line), mm, as the world takes it (`replica::arrival::middle`). */
function middleOf(m) {
  const f = fieldsOf(m), pts = f.get(OUTLINE) ?? f.get(LINE);
  if (!Array.isArray(pts) || !pts.length) return null;
  const xs = pts.map((p) => num(p[0])), zs = pts.map((p) => num(p[1]));
  return [Math.trunc((Math.min(...xs) + Math.max(...xs)) / 2), Math.trunc((Math.min(...zs) + Math.max(...zs)) / 2)];
}

/** Whether a node record is the open ground (`eden:ground`, a world's own `*:ground`): what places stand on. */
const isGround = (m) => /:ground$/.test(String(m?.get(2) ?? '').split('@')[0]);

/** The places Souls can arrive at (`replica::arrival`): the open ground's nodes with an outline or a line,
 *  `{ id, origin, at }` (`at` mm). */
export function placesOf({ nodes }) {
  const out = [];
  for (const [id, m] of nodes) {
    if (!m.has(3) || !isGround(nodes.get(idText(m.get(3))))) continue;
    const at = middleOf(m);
    if (!at) continue;
    const o = fieldsOf(m).get(ORIGIN);
    out.push({ id, origin: o instanceof Uint8Array ? Buffer.from(o).toString() : typeof o === 'string' ? o : null, at });
  }
  return out;
}

/** The set that names where new Souls arrive (#5006): a place of the world by its id or its facts id, or none with
 *  `clear`; or a refusal by name. Births ring round the place's middle from the next one; the world checks it too. */
export function arrivalOps(found, a) {
  if (!found.root) return no('arrival.no-world', 'the copy has no world yet: run status until connected is true');
  const set = (value) => [{ op: 'set', node: found.root, field: ARRIVAL, value }];
  if (a.clear) return { ops: set([]), says: 'new Souls arrive where the world\'s host put them: its arrival, else its entry' };
  const want = String(a.place ?? '').trim();
  const places = placesOf(found);
  const p = places.find((x) => x.id === want) ?? places.find((x) => x.origin === want);
  if (!p) {
    const some = places.slice(0, 8).map((x) => x.origin ?? x.id).join(', ');
    return no('arrival.unknown-place', `${want || 'nothing'} is not a place of this world (an area or a line on the open ground)${some ? `: ${some}${places.length > 8 ? ', ...' : ''}` : ''}`);
  }
  const [scope, counter] = p.id.split('-');
  const where = `${p.at[0] / 1000}, ${p.at[1] / 1000} m`;
  return { ops: set([{ hex: scope }, Number(counter)]), says: `new Souls arrive at ${p.origin ?? p.id} (${where}), from the next one born` };
}

/** The batch a world verb (`{ verb, ...args }`) makes on `copy` at world time `now`; or a refusal. */
export function worldOps(copy, w, now) {
  const found = worldOf(copy);
  if (w.verb === 'weather') return weatherOps(found.world, w, now);
  if (w.verb === 'sky') return skyOps(found.world, w);
  if (w.verb === 'ground') return groundOps(found.ground, w);
  if (w.verb === 'strike') return strikeOps(found, w, now);
  if (w.verb === 'time') return hourOps(found.world, w);
  if (w.verb === 'arrival') return arrivalOps(found, w);
  return no('edit.batch', `weather, sky, ground, strike, time or arrival, not ${w.verb}`);
}
