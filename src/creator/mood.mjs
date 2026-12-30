// A world's own mood (soulsimulation/soulsimulation#11569): colours and strengths a creator gives as numbers, for a wish that
// none of the named skies and grounds is ("a pink evening", "red earth in the garden"). Each is one set of one field, which
// the world checks (`replica::mood`, `edit.mood-malformed`), one edit and one undo; display only.
//
//   sky [--palette <name>] [--zenith|--horizon|--sun|--light|--haze '#rrggbb'] [--sun-strength 30..150]
//       [--light-strength 50..150] [--sight 100..2000] | --clear      on the world's own node; what is left out stays as it is
//       [--moon '#rrggbb'] [--moon-size 50..1500] [--moon-lit 0..100] [--stars 0..300] [--aurora|--aurora-top '#rrggbb']
//       [--aurora-strength 0..200]      soulsimulation/soulsimulation#11978, #11996: a world of an older release has none of them (`newerOf`)
//   ground [--palette <name>] [--color '#rrggbb'] [--low|--base|--high|--rock '#rrggbb'] [--area <place>] | --clear
//                                                                     on the open ground, or on one place with an outline
//
// A colour too dark to see anything by is lifted to the darkest the world takes, in its own tone, and the answer says so.

import { colourOf as plainColour } from './said.mjs';

/** The fields (`replica::mood`): the mood and the ground's colours, rows `[name, number]`; a weather's fog `[level, end]`. */
export const F_MOOD = 176, F_GROUND_COLOURS = 177, F_FOG = 178;

/** Each part: its name in the field, and the least brightest channel of a colour, or a number's range and unit. */
const SKY_PARTS = {
  zenith: ['mood:zenith', { floor: 0 }], horizon: ['mood:horizon', { floor: 0x20 }],
  sun: ['mood:sun', { floor: 0x60 }], 'sun-strength': ['mood:sun-strength', { from: 30, to: 150, unit: ' (100 is as ever)' }],
  light: ['mood:light', { floor: 0x60 }], 'light-strength': ['mood:light-strength', { from: 50, to: 150, unit: ' (100 is as ever)' }],
  haze: ['mood:haze', { floor: 0x20 }], sight: ['mood:sight', { from: 100, to: 2000, unit: ' metres one sees through the haze' }],
  moon: ['mood:moon', { floor: 0x40 }], 'moon-size': ['mood:moon-size', { from: 50, to: 1500, unit: ' percent (100 is as ever)' }],
  'moon-lit': ['mood:moon-lit', { from: 0, to: 100, unit: ' percent of its face (100 is a full moon; left out, the date says)' }],
  stars: ['mood:stars', { from: 0, to: 300, unit: ' percent (100 is as ever)' }],
  aurora: ['mood:aurora', { floor: 0x40 }], 'aurora-top': ['mood:aurora-top', { floor: 0x40 }],
  'aurora-strength': ['mood:aurora-strength', { from: 0, to: 200, unit: ' percent (100 is as ever, over 100 also faint by day)' }],
};
/** The sky's words that a world before soulsimulation/soulsimulation#11978 and #11996 does not know, and the row that only a
 *  world after both takes: falling snow (soulsimulation/soulsimulation#11832) comes in the same release, and a world says
 *  nothing of that itself, an older one takes the word and its page draws rain. */
const NEWER_SKY = ['moon', 'moon-size', 'moon-lit', 'stars', 'aurora', 'aurora-top', 'aurora-strength'], NEWEST = 'moon-lit';
const GROUND_PARTS = Object.fromEntries(['low', 'base', 'high', 'rock'].map((k) => [k, [`ground:${k}`, { floor: 0x18 }]]));
export const SKY_FLAGS = Object.keys(SKY_PARTS), GROUND_FLAGS = ['color', ...Object.keys(GROUND_PARTS)];
/** One line to copy, for whoever asked for a name that is not there. */
export const OWN_SKY = "or give colours of your own: sky --zenith '#4a6fa5' --horizon '#ffb0c0' --light '#ffd8dc' --haze '#ffc4cc' --sight 1200";
export const OWN_GROUND = "or give a colour of your own: ground --color '#9c3b22' (with --area <place>, that place alone)";

const no = (code, detail) => ({ ok: false, code, detail });
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
const channels = (n) => [n >> 16, (n >> 8) & 0xff, n & 0xff];
const of = (c) => c.reduce((n, x) => n * 256 + Math.max(0, Math.min(255, Math.round(x))), 0);
/** A colour as a number, `#rrggbb` or a plain name (`said.mjs`), or null. */
export const colourOf = (v) => { const c = plainColour(v); return c === null ? null : Number.parseInt(c.slice(1), 16); };
/** `rgb` with its brightest channel at least `floor`, in its own tone. */
export function lifted(rgb, floor) {
  const c = channels(rgb), top = Math.max(...c);
  return top >= floor ? rgb : of(top === 0 ? [floor, floor, floor] : c.map((x) => (x * floor) / top));
}

/** A field's rows as `{ name: number }`, those that read as rows. */
const heldRows = (v) => new Map((Array.isArray(v) ? v : []).filter((r) => Array.isArray(r) && r.length === 2).map(([n, x]) => [String(n), Number(x)]));

const tooDark = (c, flag, up) => `${hex(c)} for --${flag} is too dark to see by: ${hex(up)}, the darkest of its tone, is taken`;

/** The rows `held` with what `a` gives of `parts`, in the parts' order, those of a name that is not known here after them as they were, and what was lifted; or a refusal. */
function withParts(held, a, parts, verb) {
  const rows = heldRows(held), lift = [];
  for (const [flag, [name, is]] of Object.entries(parts)) {
    if (a[flag] === undefined) continue;
    if (is.floor !== undefined) {
      const c = colourOf(a[flag]);
      if (c === null) return no('mood.colour', `--${flag} is a colour, '#rrggbb', not ${a[flag]}`);
      const up = lifted(c, is.floor);
      if (up !== c) lift.push(tooDark(c, flag, up));
      rows.set(name, up);
    } else {
      const x = Number(a[flag]);
      if (!(x >= is.from && x <= is.to)) return no('mood.range', `${verb} --${flag} is ${is.from} to ${is.to}${is.unit}, not ${a[flag]}`);
      rows.set(name, Math.round(x));
    }
  }
  const known = Object.values(parts).map(([name]) => name);
  return { rows: [...known.filter((name) => rows.has(name)), ...[...rows.keys()].filter((name) => !known.includes(name))].map((name) => [name, rows.get(name)]), lift };
}

const said = (rows, parts) => rows.filter(([name]) => Object.values(parts).some(([n]) => n === name)).map(([name, x]) => {
  const [flag, [, is]] = Object.entries(parts).find(([, [n]]) => n === name);
  return `${flag.replace('-', ' ')} ${is.floor !== undefined ? hex(x) : flag === 'sight' ? `${x} m` : `${x}%`}`;
}).join(', ');
/** What a world's node or a ground holds of its own, in words; '' for none. */
export const moodSaid = (fields) => said(heldText(fields?.get(F_MOOD), SKY_PARTS), SKY_PARTS);
export const groundSaid = (v) => said(heldText(v, GROUND_PARTS), GROUND_PARTS);
const heldText = (v, parts) => { const rows = heldRows(v); return Object.values(parts).flatMap(([n]) => (rows.has(n) ? [[n, rows.get(n)]] : [])); };

/** What a world verb asks for that a world of an older release does not know: `{ asks, what, instead }`, `asks` the rows a
 *  dry check of the world's own node is asked with (it changes nothing); null when every world knows it. */
export function newerOf(w) {
  const sky = w.verb === 'sky' && w.clear !== true ? NEWER_SKY.filter((k) => w[k] !== undefined) : [], snow = w.verb === 'weather' && (w.snow !== undefined || /^(snow|snowy|snowing)$/i.test(String(w.kind ?? '').trim()));
  if (!sky.length && !snow) return null;
  const row = (flag) => { const [name, is] = SKY_PARTS[flag]; return [name, is.floor !== undefined ? 0xffffff : 100]; };
  return snow ? { asks: [row(NEWEST)], what: 'no snow falls in it yet', instead: '. ground --palette snow lays it' }
    : { asks: sky.map(row), what: `its sky does not know ${sky.map((k) => `--${k}`).join(', ')} yet`, instead: w.palette !== undefined || givesSky(Object.fromEntries(Object.entries(w).filter(([k]) => !NEWER_SKY.includes(k)))) ? '. Without it the rest can be set' : '' };
}
/** What a world's answer `a` to that dry check means for the edit: null, it knows; or the refusal, and nothing is sent. */
export const olderSaid = (a, { what, instead }) => (a.ok !== false ? null
  : a.code === 'edit.mood-malformed' ? no('mood.older-world', `this world runs an older release: ${what}${instead}`) : no(a.code, a.detail));

/** Whether `a` gives any part of a sky, or of a ground, of one's own. */
export const givesSky = (a) => a.clear === true || SKY_FLAGS.some((k) => a[k] !== undefined);
export const givesGround = (a) => a.clear === true || GROUND_FLAGS.some((k) => a[k] !== undefined);

/** The set the sky's own colours make on `world`; or a refusal. */
export function moodOps(world, a) {
  const held = world.fields.get(F_MOOD);
  if (a.clear) {
    if (SKY_FLAGS.some((k) => a[k] !== undefined)) return no('mood.clear', 'sky --clear takes every colour and strength of its own away: give none beside it');
    if (!heldRows(held).size && a.palette === undefined) return no('mood.none', 'the sky has no colours of its own to take away');
    return { ops: [{ op: 'set', node: world.id, field: F_MOOD, value: [] }], says: 'the sky, its light and its haze are as ever' };
  }
  const w = withParts(held, a, SKY_PARTS, 'sky');
  if (w.ok === false) return w;
  return { ops: [{ op: 'set', node: world.id, field: F_MOOD, value: w.rows }], says: [`of the world's own: ${said(w.rows, SKY_PARTS)}; the rest as ever, and night stays night`, ...w.lift].join('. ') };
}

/** One colour as the ground's four: a little darker low down and on steep land, a little lighter high up. */
const spread = (rgb) => { const c = channels(rgb); const dark = hex(of(c.map((x) => x * 0.8))); return { low: dark, rock: dark, base: hex(rgb), high: hex(of(c.map((x) => x + (255 - x) * 0.15))) }; };

/** The rows a ground's own colours come to, `held` with what `a` gives: `{ rows, says }`; or a refusal. */
export function groundRows(held, a) {
  if (a.clear) {
    if (GROUND_FLAGS.some((k) => a[k] !== undefined)) return no('mood.clear', 'ground --clear takes every colour of its own away: give none beside it');
    return heldRows(held).size || a.palette !== undefined ? { rows: [], says: 'the colours of its palette again' } : no('mood.none', 'that ground has no colours of its own to take away');
  }
  let all = a, dark = [];
  if (a.color !== undefined) {
    const c = colourOf(a.color);
    if (c === null) return no('mood.colour', `--color is a colour, '#rrggbb', not ${a.color}`);
    const up = lifted(c, GROUND_PARTS.base[1].floor * 1.25); // so that the low ground, a fifth darker, is not too dark either
    if (up !== c) dark = [tooDark(c, 'color', up)];
    all = { ...spread(up), ...Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)) };
  }
  const w = withParts(held, all, GROUND_PARTS, 'ground');
  if (w.ok === false) return w;
  return { rows: w.rows, says: [said(w.rows, GROUND_PARTS), ...dark, ...w.lift].join('. ') };
}
