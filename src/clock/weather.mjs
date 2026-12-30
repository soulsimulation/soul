// What the weather is now, in words (soulsimulation/soulsimulation#11526): the world's root says it in every Soul's copy
// (`replica::sky`, F_WEATHER and F_WEATHER_NEXT), whoever made it: the engine, a creator, or a creator's own rule.

import { byRoots, decode, fieldsButGround } from '../brief/copy.mjs';
import { F_FOG } from '../creator/mood.mjs';
import { KINDS, UNTIL_CHANGED } from '../creator/world.mjs';
import { worldTimeOf } from '../schedule/world.mjs';

export const F_WEATHER = 75, F_WEATHER_NEXT = 79;
const LEVELS = [[76, 'clouds'], [77, 'rain'], [78, 'wind']];
/** The end of a weather a creator set, and the rule of its creator's that a world's weather comes from (`replica::addons`). */
const F_WEATHER_UNTIL = 65, F_RULES = 170;

/** What a root's fields say: `{ kind, levels, next, least }`; null without a weather. `levels`: the clouds, rain (snow while it snows) and wind a
 *  creator set apart from the kind's own, which the page draws whatever the kind is called. `next`: the world µs the world
 *  looks at its weather again (null when not said). `least`: the weather may go on past it: a creator's ends there and the
 *  world's own, which may be the same, goes on; and a world with a rule looks a day ahead, whether or not a change is in it. */
export function weatherOfFields(fields) {
  if (!(fields instanceof Map)) return null;
  const kind = /^souls:([a-z]+)$/.exec(String(fields.get(F_WEATHER) ?? ''))?.[1], next = Number(fields.get(F_WEATHER_NEXT) ?? NaN);
  if (!Object.hasOwn(KINDS, kind ?? '')) return null;
  const levels = LEVELS.map(([f, name], i) => [kind === 'snow' && name === 'rain' ? 'snow' : name, Number(fields.get(f) ?? NaN), KINDS[kind][i]]).filter(([, is, own]) => is >= 0 && is <= 100 && is !== own);
  const fog = fields.get(F_FOG); // [level, end]: in force while this weather ends when it does
  if (Array.isArray(fog) && Number(fog[1]) === next) levels.push(['fog', Number(fog[0])]);
  const rule = fields.get(F_RULES), ruled = rule instanceof Map && rule.get(1) instanceof Map && rule.get(1).size > 0;
  return { kind, levels: levels.map(([name, is]) => `${name} ${is}%`), next: Number.isSafeInteger(next) ? next : null, least: ruled || Number(fields.get(F_WEATHER_UNTIL) ?? NaN) === next };
}

export const weatherOf = byRoots((copy) => {
  for (const hash of Object.values(JSON.parse(copy.roots()))) {
    const bytes = copy.record(hash), m = bytes && decode(bytes);
    const w = weatherOfFields(m instanceof Map ? fieldsButGround(copy, m) : null);
    if (w) return w;
  }
  return null;
});

/** "storm until 22:00", "rain until its creator changes it", with the date when that is another day, "until at least" where it may go on, and "clear (rain 80%)" with levels
 *  of its own; no end when that is not known or already past; null without a weather. */
export function weatherText(w, cal, nowUs) {
  if (!w) return null;
  const today = worldTimeOf(cal, nowUs), end = w.next !== null && nowUs !== null && w.next > nowUs ? worldTimeOf(cal, w.next) : null;
  const what = w.levels.length ? `${w.kind} (${w.levels.join(', ')})` : w.kind;
  if (w.next !== null && w.next >= UNTIL_CHANGED) return `${what} until its creator changes it`;
  if (!end || !today) return what;
  return `${what} until ${w.least ? 'at least ' : ''}${end.time}${end.date === today.date ? '' : ` on ${end.date}`}`;
}
