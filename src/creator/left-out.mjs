// What `pack save` and `scene save` (scenes.mjs) take along of a thing's words and what they leave behind, said with its
// reason: nothing a creator gave a thing stays behind unsaid (soulsimulation/soulsimulation#10890).
//
// A title, other names, a description and uses are a creator's words, which the world tells beside the thing
// (`fields`: `words`). A world opened from a file has them from its start instead, as a template has its names: the
// field holds the SHA-256 of the words, and the world tells the words of a title alone, which `space` gives as the
// thing's name. So a title is known by its hash, whichever way it was given.

import { createHash } from 'node:crypto';
import { F_COURSE, IMPORT_NAME } from '../brief/copy.mjs';
import { F_HOURS } from '../schedule/hours.mjs';
import { F_ROAM } from '../brief/roams.mjs';
import { commandPrefix } from '../cli/help-text.mjs';
import { cleanName, nameSaid } from '../soul/clean.mjs';

/** The fields a thing's words go in (souls-god.mjs `ABOUT`): title, aliases, description, uses. */
export const WORDS = { title: 4, aliases: 101, what: 106, uses: 109 };
const SAID = { title: 'its title', aliases: 'its other names, the mark of a pack or scene among them', what: 'its description', uses: 'its uses' };
/** What a thing does by itself, by the field that says it; a save keeps none of it. */
const DOES = { [F_COURSE]: 'the way it moves by itself', [F_ROAM]: 'the walk it is on', [F_HOURS]: 'its opening hours', 114: 'its stops' };
const ROOMS = 'what stands on its floors', NAME = 'its template name', WRITTEN = 'what is written on it';
/** The most things named for one reason. */
const NAMED_MOST = 8;

const isHash = (v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const hashOf = (t) => createHash('sha256').update(String(t)).digest('hex');

/** A thing's words by field number, with the title its world has from its start: `node` its row of `space` (asked `written`), `said`
 *  the daemon's `fields` answer. A name the template gave (`hall-bench-2`) is no title of the creator's. */
export function wordsOf(node, { words = {}, fields = {} }) {
  if (words[WORDS.title] !== undefined || !isHash(fields[WORDS.title])) return words;
  const title = [node.name, ...(node.called ?? [])].find((t) => t !== undefined && hashOf(t) === fields[WORDS.title]);
  return title === undefined || IMPORT_NAME.test(title) ? words : { ...words, [WORDS.title]: title };
}

/**
 * What the things of a save leave behind: `[{ what, why, things: their names, more? }]`, a row for each reason, or `[]`.
 * `things`: `[{ node, op }]`, each with the operation that was written for it; `words` and `fields` by a thing's id, as the
 * world tells them; `inside`: how many things stand on the floors of one, by its id.
 */
export function leftOut(things, { words, fields, inside = new Map() }) {
  const rows = new Map(), god = `${commandPrefix()} god`;
  const add = (what, why, node) => { const k = `${what}\n${why}`; if (!rows.has(k)) rows.set(k, { what, why, of: [] }); rows.get(k).of.push(nameSaid(cleanName(node.name ?? node.id))); };
  for (const { node, op } of things) {
    const id = String(node.id), w = words.get(id) ?? {}, f = fields.get(id) ?? {};
    for (const [k, n] of Object.entries(WORDS)) {
      if (w[n] === undefined) {
        if (!isHash(f[n])) continue;
        if (k === 'title' && IMPORT_NAME.test(node.name ?? '')) add(NAME, `the world's template gave it, not you: \`${god} about <id> --title '<name>'\` first, to take it along`, node);
        else add(SAID[k], `this world was opened from a file and tells nobody these words: write them again (\`${god} about <id>\`), then save`, node);
      } else if (k === 'aliases' ? linesOf(w[n]).filter((l) => !SCENE_MARK.test(l)).length > (op.aliases?.length ?? 0) : op[k] === undefined && String(w[n]).trim()) {
        add(k === 'aliases' ? 'some of its other names' : SAID[k], k === 'title' ? 'a title is one line' : 'more than a save takes for one thing', node);
      }
    }
    for (const n of Object.keys(w)) if (!Object.values(WORDS).includes(Number(n))) add(WRITTEN, 'a save takes a thing as it is placed, not what was written on it since', node);
    for (const [n, what] of Object.entries(DOES)) if (has(f[n])) add(what, 'a save takes a thing as it is placed: set it again where it is put down', node);
    if (inside.get(id)) add(ROOMS, 'a save takes a building without what is in its rooms: save those things by themselves, room by room', node);
  }
  return [...rows.values()].map(({ what, why, of }) => ({ what, why, things: of.slice(0, NAMED_MOST), ...(of.length > NAMED_MOST ? { more: of.length - NAMED_MOST } : {}) }));
}
/** The first sentence of a save's answer when something stays behind: how many things were saved and how many of what were not
 *  (`left`: `leftOut`'s rows; `sizes`: how many come without their size; `inside`: how many things stood in rooms). The template's own
 *  names come last: they matter least. */
export function saidFirst(saved, left, { sizes = 0, inside = 0 } = {}) {
  const things = (n) => `${n} thing${n === 1 ? '' : 's'}`, count = (r) => r.things.length + (r.more ?? 0);
  const rooms = left.find((r) => r.what === ROOMS), name = left.find((r) => r.what === NAME), rest = left.filter((r) => r !== rooms && r !== name);
  const parts = [...(rooms ? [`${things(inside)} standing in the rooms of ${count(rooms)} of them`] : []), ...rest.map((r) => (r.what === WRITTEN ? `what is written on ${count(r)}` : `${r.what.split(',')[0]} of ${count(r)}`)), ...(sizes ? [`the size of ${sizes}`] : []), ...(name ? [`${name.what} of ${count(name)}`] : [])];
  return parts.length ? `Saved ${things(saved)}. Left behind: ${parts.join('; ').replace(/\bits /g, 'the ')}. ${left.length ? '`left_out` says why.' : '`about_sizes` says why.'}` : null;
}
/** The other name a placed scene marks its things with (scenes.mjs `sceneOps`): no word of the creator's. */
export const SCENE_MARK = /^scene-[a-z0-9-]+-[0-9a-f]+-\d+$/;
/** The lines of a field's words. */
export const linesOf = (t) => String(t ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
/** Whether a field holds anything: one put down again keeps an empty list. */
const has = (v) => (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null);
