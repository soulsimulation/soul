// Whose a thing is, asked in words ("whose house is this", "what is mine", "walk home"): thirty sentences said to a Soul in its first
// hour found that `find` looked for things called "whose" and "mine", and that "walk home" named strangers' houses as the ones to try.
// Read from the marks and links `can` reads (`../check/who.mjs`), so that all three say the same.
import { nameSaid } from '../soul/clean.mjs';
import { tokensOf } from './find.mjs';

const HOME = /^(?:(?:my|our)\s+(?:own\s+)?)?home$|^(?:my|our)\s+(?:own\s+)?(?:house|cabin|cottage|flat|apartment|hut)$/;
const MINE = [/^mine$/, /^(?:what|which|is|are|any|anything|something|things?|all)\b.*\b(?:(?<!\b(?:the|an?|(?:in|inside|into|near|at|to|from|down|of)\s+(?:this|that|your|our))\s)mine|belongs?\s+to\s+me|(?:do\s+)?i\s+own)$/, /^(?:all\s+)?my\s+(?:own\s+)?(?:things|stuff|belongings|possessions)$/];
const WHOSE = [/^whose\s+(.+)$/, /^who\s+owns\s+(.+)$/, /^who(?:m)?\s+do(?:es)?\s+(.+?)\s+belong\s+to$/, /^who\s+is\s+the\s+owner\s+of\s+(.+)$/];
const HERE = /\b(?:this|that|it|these|those|here)\b/g, IS = /\b(?:is|are)\b/g;

/** What `words` ask about owning: `{ home }`, `{ mine }`, `{ whose: <the thing's words>, here }` (`here`: the one the asker is in or at), or null. */
export function ownAsked(words) {
  const t = String(words ?? '').toLowerCase().replace(/[’']s\b/g, ' is').replace(/[?.!]+$/, '').replace(/\s+/g, ' ').trim();
  if (HOME.test(t)) return { home: true };
  if (MINE.some((m) => m.test(t))) return { mine: true };
  const m = WHOSE.map((w) => w.exec(t)).find(Boolean);
  if (!m) return null;
  const here = m[1].search(HERE) >= 0, whose = m[1].replace(HERE, ' ').replace(IS, ' ').replace(/\s+/g, ' ').trim();
  if (['turn', 'move', 'go'].includes(whose)) return null; // of a game: its table says
  return whose || here ? { whose, here } : null;
}

/** Whether "mine", said alone, is a place here: the old mine goes by that word, and `find mine` finds it. */
export const isTheMine = (rows, words) => /^\s*mine[?.!]*\s*$/i.test(String(words ?? '')) && [...rows.values()].some((r) => r.soul === undefined && /\bmine\b/i.test(String(r.name ?? '').replace(/[-_]/g, ' ')));

const BUILT = new Set(['building', 'place']);
/** What is `me`'s here (`owns(row)`), a thing in another of them aside, nearest first (`metres(row)`); for a `home` what one can be in. */
export function ownedBy(rows, owns, { home = false, metres = () => undefined } = {}) {
  const all = [...rows.values()].filter((r) => r.scale !== 'soul' && owns(r)), ids = new Set(all.map((r) => r.id));
  const inOne = (r) => { const seen = new Set(); for (let p = rows.get(r.parent); p && !seen.has(p.id); p = rows.get(p.parent)) { if (ids.has(p.id)) return true; seen.add(p.id); } return false; };
  return all.filter((r) => !inOne(r) && (!home || BUILT.has(r.scale))).sort((a, b) => (metres(a) ?? Infinity) - (metres(b) ?? Infinity));
}

/** The row "whose house is this" means: what the asker is in or on (a chair too), by the words said, or the building round it; null for none. */
export function aroundMe(rows, me, words) {
  const said = tokensOf(words), up = [], seen = new Set();
  for (let r = rows.get(rows.get(me)?.parent); r && !seen.has(r.id); r = rows.get(r.parent)) { seen.add(r.id); up.push(r); }
  const called = up.find((r) => said.length && said.every((w) => tokensOf(`${r.name} ${String(r.kind).split(':').at(-1)}`).includes(w)));
  return called ?? (!said.length || said.every((w) => ['house', 'home', 'building', 'place'].includes(w)) ? up.find((r) => r.scale === 'building') ?? null : null);
}

/** The answer to `own` (`ownAsked`'s). `ask(words)`: `find`'s own answer; `whose(row)`: `{ owner, private? }`, `owner` null for nobody. */
export function ownAnswer(own, { rows, me, ask, owns, whose, metres, holding = [] }) {
  if (own.whose === undefined) {
    const its = ownedBy(rows, owns, { home: own.home, metres }), found = its.slice(0, 8).flatMap((r) => ask(r.id).found?.slice(0, 1) ?? []).map((r) => ({ ...r, owner: 'you' }));
    const hold = own.mine && holding.length ? { holding } : {};
    if (found.length) return { found, ...(its.length > found.length ? { more: its.length - found.length } : {}), ...hold };
    return { found, note: own.home ? noHome(rows, owns) : `Nothing in this world is marked as yours${holding.length ? '; what you hold is under `holding`' : ', and your hands are empty'}. What belongs to no Soul, anybody may use.`, ...hold };
  }
  const around = own.here ? aroundMe(rows, me, own.whose) : null, a = ask(around ? around.id : own.whose || 'building');
  if (!a.found?.length) return a;
  const found = a.found.slice(0, around ? 1 : Math.min(a.tied ?? 1, 3)).map((r) => { if (r.soul !== undefined) return r; const w = whose(rows.get(r.id) ?? r); return { ...r, owner: w.owner ?? 'nobody', ...(w.private ? { private: true } : {}) }; });
  const said = (r) => r.soul !== undefined ? `${nameSaid(r.name)} is a Soul: a Soul belongs to nobody here` : `${nameSaid(r.name)} ${r.owner === 'you' ? 'is yours' : r.owner === 'nobody' ? `belongs to no Soul${r.private ? ', and is private' : ': anybody may use it'}` : `is ${r.owner}'s${r.private ? ', and private' : ''}`}`;
  const { tied: _t, more: _m, ...rest } = a;
  return { ...rest, found, note: `${own.here && !around ? 'The nearest by those words: ' : ''}${found.map(said).join('; ')}.` };
}

/** Why "home" is no place to go to yet. */
export const noHome = (rows, owns) => `You have no home in this world yet: no house here is marked as yours${ownedBy(rows, owns).length ? ' (`find what is mine`: what is)' : ''}. Ask which place is meant, or pick one and go there by its name.`;
