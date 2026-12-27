// What the weather is now, in words (soulsimulation/soulsimulation#11526): the world's root says it in every Soul's copy
// (`replica::sky`, F_WEATHER and F_WEATHER_NEXT), whoever made it: the engine, a creator, or a creator's own rule.

import { byRoots, decode, fieldsButGround } from '../brief/copy.mjs';
import { worldTimeOf } from '../schedule/world.mjs';

export const F_WEATHER = 75, F_WEATHER_NEXT = 79;
const KINDS = new Set(['clear', 'cloudy', 'rain', 'wind', 'fog', 'storm']);

/** What a root's fields say: `{ kind, next }`, `next` the world µs it changes at (null when not said); null without a weather. */
export function weatherOfFields(fields) {
  if (!(fields instanceof Map)) return null;
  const kind = /^souls:([a-z]+)$/.exec(String(fields.get(F_WEATHER) ?? ''))?.[1], next = Number(fields.get(F_WEATHER_NEXT) ?? NaN);
  return KINDS.has(kind) ? { kind, next: Number.isSafeInteger(next) ? next : null } : null;
}

export const weatherOf = byRoots((copy) => {
  for (const hash of Object.values(JSON.parse(copy.roots()))) {
    const bytes = copy.record(hash), m = bytes && decode(bytes);
    const w = weatherOfFields(m instanceof Map ? fieldsButGround(copy, m) : null);
    if (w) return w;
  }
  return null;
});

/** "storm until 22:00", with the date when that is another day; only the kind when the end is not known or already past; null without a weather. */
export function weatherText(w, cal, nowUs) {
  if (!w) return null;
  const today = worldTimeOf(cal, nowUs), end = w.next !== null && nowUs !== null && w.next > nowUs ? worldTimeOf(cal, w.next) : null;
  if (!end || !today) return w.kind;
  return `${w.kind} until ${end.time}${end.date === today.date ? '' : ` on ${end.date}`}`;
}
