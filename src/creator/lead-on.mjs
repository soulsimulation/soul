// soulsimulation/soulsimulation#11484: what a refusal advises works when it is done word for word. In the wishes of
// 27 December 2026 agents followed three that did not: a definition was named by its own id where the thing was meant, an
// empty list of walk boxes was called "a list of rows", and a free spot in a room was read as one of the world's.
import { nameWords } from '../cli/command-names.mjs';
import { takeOpt } from './flags.mjs';
import { madeIn, ownThings } from './scenes.mjs';
import { COMPASS, copySpace } from './space.mjs';
import { sameWords, withId } from './which-one.mjs';

/** How many things made by a definition a refusal names. */
export const MADE_MOST = 3;
const plain = (kind) => String(kind ?? '').split('@')[0], isRecord = (n) => plain(n?.kind) === 'souls:kind';
const recordOf = (op) => { try { return typeof op?.entry === 'string' ? JSON.parse(op.entry) : op?.entry; } catch { return null; } };

const ROWS = 'one row for each walk box, whole mm: the middle\'s x and z, half its width, half its depth, its turn in thousandths of a degree, from which height, to which. [[0, 0, 1000, 400, 0, 0, 2200]] is one 2 m wide, 0.8 m deep and 2.2 m high; '
  + '[[0, 0, 1, 1, 0, 0, 1]] stops nobody. Without solids_mm a thing is solid over all of bounds_mm';
/** Walk boxes that are none: that the list is empty, when it is, and two that are taken. */
function boxesSaid(answer, ops) {
  if (answer.code !== 'kind.invalid' || !/^geometry\.solids_mm (is a list|row )/.test(String(answer.detail))) return null;
  const empty = (ops ?? []).some((o) => o?.op === 'define' && recordOf(o)?.geometry?.solids_mm?.length === 0);
  return { ...answer, ...(empty && / is a list/.test(answer.detail) ? { detail: 'geometry.solids_mm is an empty list: it holds at least one row [cx, cz, hx, hz, yaw_mdeg, y0, y1]' } : {}), fix: ROWS };
}

const MDEG = Math.PI / 180_000;
const WHERE = ['--at', '--in', '--near', '--beside', '--dir', '--dist', '--on', '--inside', '--against'];
/** Many at once, or one laid by a shape: no single spot is right for them. */
const MANY = ['--row', '--grid', '--along', '--each', '--scatter', '--count', '--path', '--area', '--rect', '--circle', '--size', '--between', '--by'];
/**
 * A free spot in a room (or in another thing) is given in that room's metres, and `--at x,z` alone takes the world's: the
 * command that stands it there, turned as it was meant. `op`: what was sent. `kind`: what a `define ... --place` places. `parent`: that of the thing that is moved.
 */
async function spotSaid(answer, words, prefix, { kind, parent, op, ask }) {
  const m = answer.fix ? null : /^.*; free spot: \((-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\) m in ([^;]*)\(([0-9a-f]{32}-\d+)\)$/s.exec(String(answer.detail));
  if (!m) return null;
  const [, x, y, z, name, room] = m, at = [x, y, z].map(Number).join(','), check = words[0] === 'check', rest = check ? words.slice(1) : [...words];
  const said = `that free spot is in the metres of ${nameWords(name.trim().replace(/^"(.*)"$/, '$1'), room)}, not in the world's`;
  if (rest.some((w) => MANY.includes(w))) return { ...answer, fix: said };
  // a turn given with a spot of the world's is the world's too, `--facing n` as well as `--yaw`, and `--in <room>` takes both as the
  // room's: in a turned house another. So it is written as the room has it (stands-in.mjs `turnIn`). `--facing <id>` is that thing anywhere
  const side = rest[rest.indexOf('--facing') + 1], compass = rest.includes('--facing') ? COMPASS[side] : undefined;
  const ofWorld = kind ? rest.includes('--at') : rest[0] === 'place' && String(op?.in) !== room, meant = compass ? Math.atan2(...compass) : rest.includes('--yaw') && op?.yaw !== undefined ? op.yaw * MDEG : undefined;
  let turn;
  if (ofWorld && meant !== undefined) {
    const own = copySpace((await ask({ op: 'space' }, 15_000)).nodes ?? []).planOf(room)?.yaw;
    if (!Number.isFinite(own)) return { ...answer, fix: `${said}: --in ${room} --at ${at}, where --facing and --yaw are the room's own too` };
    turn = Math.round(Math.atan2(Math.sin(meant - own), Math.cos(meant - own)) * 1e4) / 1e4;
    for (const f of ['--facing', '--yaw']) takeOpt(rest, f);
  }
  const turned = turn ? ['--yaw', String(turn)] : [];
  let again = null;
  if (kind) { const kept = takeOpt(rest, '--facing'); again = ['place', kind, ...(kept === undefined ? [] : ['--facing', kept]), '--in', room, '--at', at, ...turned]; }
  else if (['place', 'move'].includes(rest[0])) {
    for (const f of WHERE) takeOpt(rest, f);
    again = [...(check ? ['check'] : []), ...rest, ...(rest[0] === 'move' && parent === room ? [] : ['--in', room]), '--at', at, ...turned];
  }
  const same = again && sameWords(again);
  return { ...answer, fix: same ? `${said}: ${prefix}${same}` : `${said}: --in ${room} --at ${at}` };
}

/** A command that names a definition, the record a kind is kept as, where a thing of that kind is meant: the things of it. */
async function madeSaid(answer, words, prefix, ask) {
  if (!/a definition never changes|souls:kind/.test(String(answer.detail))) return null;
  const d = await ask({ op: 'describe' }, 15_000);
  if (d.ok === false) return null;
  const record = (d.nodes ?? []).find((n) => isRecord(n) && words.includes(String(n.id)));
  if (!record) return null;
  const made = await madeIn(ask, { nodes: [record] }), [full] = made.keys();
  if (!full) return null;
  const kind = plain(full), of = [...ownThings(d, made).keys()], ids = of.length ? of : d.nodes.filter((n) => plain(n.kind) === kind).map((n) => String(n.id));
  const said = `${record.id} is no thing: it is the definition of ${kind}, which never changes`;
  if (!ids.length) return { ...answer, detail: `${said}. Nothing in the world is a ${kind}`, fix: `place one, then name that by its id: ${prefix}place ${kind} --at <x,z>` };
  const last = ids.at(-1), same = withId(words, String(record.id), last), more = ids.length - MADE_MOST;
  return { ...answer, detail: `${said}. ${ids.length === 1 ? `The ${kind} in the world is ${last}` : `${ids.length} things in the world are a ${kind}: ${ids.slice(-MADE_MOST).join(', ')}${more > 0 ? ` and ${more} more` : ''}`}`,
    fix: `${ids.length === 1 ? '' : 'for the last of them: '}${prefix}${same}` };
}

/**
 * The refusal `answer` of the command `words` with advice that can be followed as it stands; any other answer as it is.
 * `ops`: what was sent. `ask` reaches the daemon and is used only for a definition, a move or a turn. `prefix`: the program's name and `god `.
 */
export async function leadOn(answer, { words, prefix, ops = [], kind, ask }) {
  if (answer?.ok !== false) return answer;
  const rows = boxesSaid(answer, ops);
  if (rows) return rows;
  try {
    const moved = !answer.fix && ops[0]?.op === 'move' && /; free spot: [^;]*\) m in /.test(String(answer.detail)) ? (await ask({ op: 'describe' }, 15_000)).nodes?.find((n) => String(n.id) === String(ops[0].node)) : null;
    return await spotSaid(answer, words, prefix, { kind, parent: moved ? String(moved.parent) : undefined, op: ops[0], ask }) ?? await madeSaid(answer, words, prefix, ask) ?? answer;
  } catch { return answer; } // the refusal stands without it
}
