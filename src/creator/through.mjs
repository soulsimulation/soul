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
import { decode } from '../brief/copy.mjs';
import { commandPrefix } from '../cli/help-text.mjs';

/** The parameter of an edit that names what it puts through others on purpose (engine docs/intents.md). */
const PARAM = 12;
const puts = (o) => o?.op === 'place' || o?.op === 'move';
/** `ops` with each thing they put meant to stand through what is there. */
export const meantThrough = (ops) => ops.map((o) => (puts(o) ? { ...o, through: true } : o));
/** Which of `ops`, from 0, are meant so. */
export const throughOf = (ops) => (Array.isArray(ops) ? ops.flatMap((o, k) => (puts(o) && o.through === true ? [k] : [])) : []);
/** Whether the intent `bytes` says so: a kit before #11654 leaves it out without a word. */
export function saysThrough(bytes) { try { return decode(bytes).get(4)?.has(PARAM) === true; } catch { return false; } }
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
