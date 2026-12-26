// What a creator's message from the page is about: the things selected there, a box drawn, the point clicked on the
// ground, and where the camera stands and looks. The page writes it as the message's last line,
//
//   about: {"selected":[{"id":"…","at":[x,z]}],"more":2,"box":[x0,z0,x1,z1],
//           "point":[x,y,z],"view":{"from":[x,y,z],"to":[x,y,z]}}
//
// (metres, the world's frame; every part may be missing), since the mailbox carries words alone: a client from before
// this reads the line as words, and a page from before it sends none. Here the line is taken off, so `text` is what the
// owner typed, and its facts go beside it as `about`. Only ids and numbers are read from it: a thing's name can be
// anybody's words, so the page sends none, and the name, kind and place told are the ones this client's own copy has. It
// belongs to its own message: nothing is carried to the next one.

import { inOf, chainOf, upOf } from '../find/find.mjs';
import { insideOf } from '../brief/inside.mjs';
import { spotOf } from './reads.mjs';

/** The longest `about` line read, bytes (the page writes at most 700); the most things it names. */
export const ABOUT_BYTES = 1000, SELECTED_MOST = 20;
/** With nothing selected: the most things named as near what the owner looks at, and how far from it, metres. */
export const NEAR_MOST = 3, NEAR_M = 15;
/** The note with `near`: a guess is never made for the owner. */
export const NEAR_NOTE = 'your owner selected nothing: `near` is only what stands closest to where they look. If their words need one thing ("that one"), ask which before you change anything: ack <this message\'s id> "<question>"';

const ID = /^([0-9a-f]{32})[.-](\d+)$/;
/** Kinds that are ground or a named area: where they are is their outline, not their own spot (often the world's middle). */
const GROUND = /:(room|floor|ground|world|extent|place|area|storey|level|terrain|zone|field|lawn|meadow|path|road|kind)$/;
const plain = (k) => String(k ?? '').replace(/@.*$/, '');
const isGround = (r) => r.scale === 'region' || r.scale === 'place' || GROUND.test(plain(r.kind));
const oneLine = (t) => String(t).replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, ' ').trim().slice(0, 120);
const r2 = (n) => Math.round(n * 100) / 100 + 0;
/** `v` as `n` numbers within the world's frame, or undefined. */
const numbers = (v, n) => (Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Math.abs(x) <= 1e6) ? v.map(r2) : undefined);

/** `{ text, said }`: the owner's words, and what the line says when `text` ends with one; else `{ text }` as it came. */
export function splitAbout(text) {
  const all = String(text ?? ''), at = all.lastIndexOf('\n'), line = at < 0 ? '' : all.slice(at + 1).trim(), words = all.slice(0, Math.max(at, 0)).trimEnd();
  if (!words || !line.startsWith('about: {') || Buffer.byteLength(line) > ABOUT_BYTES) return { text: all };
  let j;
  try { j = JSON.parse(line.slice(7)); } catch { return { text: all }; }
  const selected = (Array.isArray(j.selected) ? j.selected : []).slice(0, SELECTED_MOST).flatMap((s) => {
    const m = ID.exec(s?.id);
    return m ? [{ id: `${m[1]}-${m[2]}`, ...(numbers(s.at, 2) ? { at: numbers(s.at, 2).join(',') } : {}) }] : [];
  });
  const box = numbers(j.box, 4), point = numbers(j.point, 3), from = numbers(j.view?.from, 3), to = numbers(j.view?.to, 3);
  const said = { ...(selected.length ? { selected, ...(Number.isSafeInteger(j.more) && j.more > 0 ? { more: j.more } : {}) } : {}),
    ...(box && box[0] < box[2] && box[1] < box[3] ? { box } : {}), ...(point ? { point } : {}), ...(from && to ? { view: { from, to } } : {}) };
  return Object.keys(said).length ? { text: words, said } : { text: all };
}

/**
 * `said` (from `splitAbout`) as the agent reads it, from the copy `rows` (named as `find` names them): each selected
 * thing by its id, name, kind, place (`at`, as `--at` takes it; none for ground or a named area) and what it is in; one
 * the copy lacks is `gone`, with where the page had it. `box` as `--rect` takes it, `point` as `--at` does. With nothing selected, no box and no
 * point, the things nearest to what the owner looks at are `near`, with NEAR_NOTE. An empty copy says no more than the page did.
 * `again`: the short form for a message told once already: ids and places, no view and nothing near.
 */
export function aboutOf(rows, said, { again = false } = {}) {
  const { selected, more, box, point } = said, view = again ? undefined : said.view, memo = new Map(), known = rows.size > 0;
  const at = (r) => { const p = isGround(r) ? null : spotOf(rows, r.id, memo); return p ? { at: `${r2(p[0] / 1e6)},${r2(p[2] / 1e6)}` } : {}; };
  const facts = (r) => {
    if (again) return { id: r.id, ...at(r) };
    const place = inOf(r, (chainOf(rows, insideOf(rows), r) ?? upOf(r)).filter((u) => u.id !== r.id && u.name !== r.name));
    return { id: r.id, name: oneLine(r.name), kind: r.soul ? 'soul' : plain(r.kind), ...at(r), ...(place ? { in: place } : {}) };
  };
  const near = known && view && !selected && !box && !point ? nearest(rows, view.to, memo) : [];
  return { ...(selected ? { selected: selected.map((s) => (rows.has(s.id) ? facts(rows.get(s.id)) : { ...s, ...(known ? { gone: true } : {}) })), ...(more ? { more } : {}) } : {}),
    ...(box ? { box: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2, box[2] - box[0], box[3] - box[1]].map(r2).join(',') } : {}),
    ...(point ? { point: `${point[0]},${point[2]}`, height: point[1] } : {}), ...(view ? { view } : {}),
    ...(near.length ? { near: near.map(({ r, metres }) => ({ ...facts(r), metres })), note: NEAR_NOTE } : {}) };
}

/** The things of `rows` nearest in plan to `to` ([x, y, z] m), within NEAR_M: no Soul, part, room, place or
 *  ground, and nothing in another thing or a Soul's hands (what a closed chest holds is not in sight). */
function nearest(rows, to, memo) {
  const out = [], held = (r) => { for (let p = rows.get(r.parent), n = 0; p && n < 64; p = rows.get(p.parent), n++) if (!isGround(p) && p.scale !== 'building') return true; return false; };
  for (const r of rows.values()) {
    if (r.soul || r.members || r.scale === 'part' || isGround(r) || held(r)) continue;
    const p = spotOf(rows, r.id, memo), metres = p ? Math.hypot(p[0] / 1e6 - to[0], p[2] / 1e6 - to[2]) : Infinity;
    if (metres <= NEAR_M) out.push({ r, metres: Math.round(metres * 10) / 10 });
  }
  return out.sort((a, b) => a.metres - b.metres).slice(0, NEAR_MOST);
}
