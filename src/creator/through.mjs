// soulsimulation/soulsimulation#11654: a thing that is meant to stand through another. The world refuses it, for in most
// edits it is a slip; `--through` says of one thing that it is none: a hull through a house's wall, a trunk through a deck.
//
//   god place <kind> --at x,z --through        move, define ... --place, make ... --place, adopt ... --place and a line of
//                                              a batch take it too; in a JSON batch an operation says `"through": true`
//
// - The thing stands where it was put or not at all: with `--through` it never steps aside (free-place.mjs).
// - The floors of a building hold only what is in it. What stands through its wall and on its floor is put into that
//   building, at the very spot, when the world says so (`into`); the answer says which one it belongs to now (`housed`).
//   A thing that is there already gets a new id by that, as by any move into another parent.
// - A door or a stair it shuts off is no refusal: the answer names the nearest spot that keeps it open (`keeps_open`).
// - A world that cannot do it is never offered the word: this client's own kit says whether it can be said (`kitPuts`), and the
//   world's release whether it is read (`worldPuts`). Typed all the same, it is refused before anything is sent (`cannotSaid`).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { decode } from '../brief/copy.mjs';
import { commandPrefix } from '../cli/help-text.mjs';

/** The parameter of an edit that names what it puts through others on purpose (soulsimulation/soulsimulation, v2/docs/intents.md). */
const PARAM = 12;
const puts = (o) => o?.op === 'place' || o?.op === 'move';
/** `ops` with each thing they put meant to stand through what is there. */
export const meantThrough = (ops) => ops.map((o) => (puts(o) ? { ...o, through: true } : o));
/** Which of `ops`, from 0, are meant so. */
export const throughOf = (ops) => (Array.isArray(ops) ? ops.flatMap((o, k) => (puts(o) && o.through === true ? [k] : [])) : []);
/** Whether the intent `bytes` says so: a kit before #11654 leaves it out without a word. */
export function saysThrough(bytes) { try { return decode(bytes).get(4)?.has(PARAM) === true; } catch { return false; } }
/** The parameters of an edit that nobody sends, as the library `wire` writes it with `more` beside its one operation. */
export function writtenBy(wire, more) {
  const zero = '00'.repeat(16), basis = new Uint8Array(Buffer.from(`8450${zero}8250${zero}000100`, 'hex')); // a world's version, of none
  return decode(wire.wireEdit(new Uint8Array(16), 1n, true, 1n, basis, JSON.stringify({ ...more, ops: [{ op: 'move', node: `${zero}-1`, at: [0, 0, 0] }] }))).get(4);
}
/** Whether the library `wire` can say it at all: one before #11654 leaves it out without a word. */
export function kitPuts(wire) { try { return writtenBy(wire, { through: [0] }).has(PARAM); } catch { return false; } }
/** The same of the library in the folder `pkg`, for a command that has not loaded it. */
export async function pkgPuts(pkg) {
  try { const wire = await import(pathToFileURL(join(pkg, 'replica.js')).href); wire.initSync({ module: readFileSync(join(pkg, 'replica_bg.wasm')) }); return kitPuts(wire); } catch { return false; }
}
/** The newest release whose world does not read it. */
export const THROUGH_NOT_TO = [0, 205];
/** Whether a world that says `world` of itself (`/v1/config`; null: it did not answer) may read it. One that names no release (a world made
 *  from a checkout) may be of any day: the edit goes, and the world answers for itself (`edit.cannot-through`, nothing changed). */
export function worldPuts(world) {
  const at = /^(\d+)\.(\d+)/.exec(world?.release ?? '')?.slice(1).map(Number);
  return !at || at[0] > THROUGH_NOT_TO[0] || (at[0] === THROUGH_NOT_TO[0] && at[1] > THROUGH_NOT_TO[1]);
}
/** Whether a command's words, or the lines or operations of its batch (`text`), ask for it; what stands in quotes is a title or a line about the thing. */
export const asksThrough = (words, text = '') => words[0] !== 'help' && (words.includes('--through') || (words.includes('batch') && [...words, text].some((t) => /(?:^|\s)--through(?:\s|$)/.test(t.replace(/"[^"\n]*"|'[^'\n]*'/g, '""')) || /"through"\s*:\s*true/.test(t))));
/** What a creator is told who asks for it in a world that cannot do it. `exact`: whether the command has that word. */
export const cannotSaid = (exact = true) => `that can't be done here yet: \`--through\` lets a thing stand through another on purpose. Nothing was sent. Leave it out: where something else stands, the thing goes to free ground close by, and the answer says where, or names the nearest${exact ? '. With `--exact` in its place it stands right there, or is refused where the two would overlap' : ''}`;
/** A text of this client's own (a help page, the forms, a usage) without the word, for a world that cannot do it. */
export const withoutThrough = (text) => String(text).replace(/; `--through`: in it(?=\))|, `--through`: in it(?=\))| \[--through\]|(?: or |\|)--through\b/g, '').replaceAll('--at, --near and --through go', '--at and --near go')
  .replace(/; --through puts it there through what is there, on purpose \([^()]*(?:\([^()]*\)[^()]*)*\)/g, '');

/** `--through` taken from a place's or a move's words: whether it was there. */
export function takeThrough(verb, words) {
  const k = ['place', 'move'].includes(verb) ? words.indexOf('--through') : -1;
  if (k >= 0) words.splice(k, 1);
  return k >= 0;
}
/** The operation `op` at the same spot, in the building whose floors it stands on (`into`, a refusal's). */
export function putInto(op, into) {
  const { at: _, atUm: __, on_ground: ___, yaw: ____, orientation: _____, support: ______, ...rest } = op;
  return { ...rest, in: into.in, atUm: into.atUm, orientation: into.turn };
}
/** The one thing that `req` moves with `--through` and that the world would have in a building instead (`answer.into`), as a move
 *  into it (`reparentOps`), or null. */
export function movedInto(req, answer) {
  if (answer?.ok !== false || !answer.into) return null;
  const node = req.world ? req.world.verb === 'move' && req.world.through && req.world.refs?.length === 1 && req.world.refs[0]
    : req.ops?.length === 1 && req.ops[0].op === 'move' && req.ops[0].through && req.ops[0].node;
  return node ? { op: 'move', node: String(node), into: answer.into.in, atUm: answer.into.atUm, orientation: answer.into.turn } : null;
}

const metres = (um) => um.map((v) => Math.round(v / 1e4) / 100 + 0);
/** The spot that keeps open what the edit shut off, from the daemon's fact: `[{ id, in?, at }]`, metres. */
export const keptOpen = (free, id) => (free && id !== undefined ? { keeps_open: [{ id: String(id), at: free.in === undefined ? [free.atUm[0], free.atUm[2]].map((v) => metres([v])[0]) : metres(free.atUm), ...(free.through ? { through: true } : {}) }] } : {});
/** An answer whose edit shut something off (`keeps_open`), each with the command that opens it again. */
export function withKeepsOpen(answer, creator) {
  const all = answer?.keeps_open;
  if (!Array.isArray(all) || !all.length) return answer;
  return { ...answer, keeps_open: all.map(({ through, ...r }) => ({ ...r, fix: `${commandPrefix()} god move ${r.id} --at ${r.at.join(',')}${through ? ' --through' : ''}${creator ? ` --creator ${creator}` : ''}` })) };
}
/** The turn `[w, x, y, z]` as a command's words, for one that stands upright. */
const turned = ([w, x, y, z]) => (Math.abs(x) + Math.abs(z) > 0 ? '' : ` --yaw ${Math.round((Math.atan2(y, w) * 360_000) / Math.PI) / 1000 + 0}deg`);
/** The command that puts `node` into the building whose floors it stands on, turned as the edit would have it. */
export const intoFix = (node, into) => `put it in that building, by a command of its own: ${commandPrefix()} god move ${node} --in ${into.in} --at ${into.atUm.map((v) => Math.round(v / 1000) / 1000 + 0).join(',')}${turned(into.turn)} --through`;
/** What a refusal says of one that may be meant so. */
export const THROUGH_FIX = 'if it is meant to stand through that, send the same again with --through';
