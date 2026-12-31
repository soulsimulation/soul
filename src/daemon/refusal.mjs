// A refusal as an agent reads it: the world's own words for why (an answer's detail, field 8, which the WASM `wireFrame`
// puts last on its line), and the next step after a refusal that names an activity or a body an activity holds. Pure:
// the daemon hands in the copy's rows and the events it logged.

import { rolesOf } from '../together/join.mjs';
import { UNKNOWN_HERE } from '../together/members.mjs';
import { nameArg } from '../cli/command-names.mjs';
import { moveFormOf } from './ranked.mjs';
import { authoredIn, cleanName, nameSaid, saidWords } from '../soul/clean.mjs';

const ID = /^[0-9a-f]{32}-\d+$/;

/** A `wireFrame` line split as the daemon reads it: its seven fields, then the refusal's detail (with its spaces). */
export function answerParts(line) {
  const [kind, a, b, c, d, names = '-', op = '-', ...said] = String(line).split(' ');
  return { kind, a, b, c, d, names, op, detail: kind === 'answer' ? said.join(' ') : '' };
}

/** An accepted answer's times, from its line's detail (`left_us=<µs>`, and a walk's ` expected_us=<µs>`, souls#6621):
 *  `{ left_ms, expected_ms? }`, or null when the detail is not these (a joint move's accept, any other answer). */
export function progressTimes(c, said) {
  const m = Number(c) === 3 ? /^left_us=(\d+)(?: expected_us=(\d+))?$/.exec(String(said)) : null;
  return m ? { left_ms: Math.round(Number(m[1]) / 1000), ...(m[2] !== undefined ? { expected_ms: Math.round(Number(m[2]) / 1000) } : {}) } : null;
}

/** A refusal's detail as a person reads it: µm in metres, and each body or thing it names (the world's short form,
 *  `<first scope byte>:<counter>`) by its name and id in the copy, when one row there is it. A Soul's id (a link's end,
 *  `who may: its player, a2:0`, soulsimulation/soulsimulation#8188) is its body's row, the row whose `soul` it is. The
 *  short form is not always one thing's: two Souls whose ids begin with the same byte are both `54:0`, so each is named
 *  (soulsimulation/soulsimulation#8796). One no row is, is said to be unknown here, never left as a bare id; a time of
 *  day (`12:30`) reads as the same form and stays as it is when no row is it. `rows`: the copy's rows. `kinds`: the kinds
 *  held, whose own words for a refusal stand in quotes. `parts`: the same words as the world gives them apart (`partsOf`), when it does. */
export function readableDetail(text, rows, kinds = null, parts = null) { return detailWith(refusalSaid(text, kinds, saidWords, parts), rows, (r) => (r.name ? nameSaid(r.name) : 'it')); }

/**
 * soulsimulation/soulsimulation#8122: the same words for this client's own readers: each short id as a full id, and no
 * name. A name is text another person chose, and can hold any phrase a reader looks for (`next:`, `in 5 s`, a place to
 * stand); every reader of the world's words is given these, never the words with names, which are for people and
 * are not read back. A kind's own words for a refusal (its `says`) are another's too: `kinds`' are taken out, and so is
 * a next step that holds a name of theirs no command is written with.
 */
export function sentDetail(text, rows, kinds = null, parts = null) {
  return detailWith(refusalSaid(text, kinds, () => '', parts), rows, () => 'it');
}

const refusalSaid = (text, kinds, put, parts) => (parts && partsSaid(parts, kinds, put)) ?? worldSaid(text, kinds, put);
/** The most characters `detailWith` gives on: the kind's own words are cut to it, never what the world says. */
const SAID_MOST = 400;
/** A refusal's words from its parts: which are the kind's own is known, not looked for. Null when the world's alone are too long to give on whole. In the
 *  rest a name no command is written with (a kind defined before the world refused such names) is its author's still, and so is all from a `next:` on: the
 *  world says its own step apart. A step that is cut or holds either is its author's too. */
function partsSaid(parts, kinds, put) {
  const [what, own, then, step] = [parts.what, parts.own, parts.then, parts.step].map((t) => cleanName(t, Infinity));
  // As whole words, and none without a letter: a form named `2` is not the 2 of `in 12 s`.
  const odd = authoredIn(kinds).odd.filter((o) => /\p{L}/u.test(o)).map((o) => o.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')).join('|');
  const theirs = new RegExp(`${NEXT}.*$${odd && `|(?<![\\p{L}\\p{N}_])(?:${odd})(?![\\p{L}\\p{N}_])`}`, 'gu'), apart = (t) => t.replace(theirs, (o) => put(o));
  const before = apart(what), after = apart(then);
  const next = !step ? '' : step.endsWith('…') || step.search(theirs) >= 0 ? put(`${NEXT} ${step}`) : `${NEXT} ${step}`, last = `${after && !/^[;,]/.test(after) ? '; ' : ''}${after}${next ? `; ${next}` : ''}`;
  const room = SAID_MOST - before.length - last.length - 5; // a colon, a space, two quotes, the mark of a cut
  if (room < 0) return null;
  const said = own && put(own.length <= room ? own : `${own.slice(0, room)}…`);
  return `${before}${said ? `: ${said}` : ''}${last}`;
}

const NEXT = 'next:';
/** Whether the step `step` of the world's words may be the author's `own`: the same, `own` with the world's words after it, or `own` cut (`…`). */
const beginsAs = (step, own) => step === own || (step.startsWith(own) && /^[;,.…\s]/.test(step.slice(own.length))) || (step.endsWith('…') && own.startsWith(step.slice(0, -1).trim()));
/**
 * The world's words `text` for a refusal, clean, with each author's words of `kinds` in them as `put` gives them (`''`: out, with the colon before
 * them). The world writes those raw, after its own (`<its words>: <theirs>; next: <its step>`), and cuts what is too long with a mark (replica
 * `answer_detail`): the beginning before the mark is found too. A step that is cut, begins as one in an author's words does, or holds a name of theirs that no
 * command is written with, is theirs or not to be told from it: then all from the first `next:` on is.
 */
function worldSaid(text, kinds, put) {
  const clean = cleanName(text, Infinity);
  let out = clean;
  const { said, odd } = authoredIn(kinds), kept = [], whole = (s) => s.replace(/\u0000(\d+)\u0000/g, (_, k) => kept[Number(k)]);
  const take = (from, to) => {
    const words = put(out.slice(from, to));
    if (words) kept.push(words);
    out = words ? `${out.slice(0, from)}\u0000${kept.length - 1}\u0000${out.slice(to)}` : `${out.slice(0, from).replace(/:\s*$/, '')}${out.slice(to)}`;
  };
  for (const own of said) {
    for (let at = out.indexOf(`: ${own}`); at >= 0; at = out.indexOf(`: ${own}`, at + 1)) if (/^(?:$|[;,\s])/.test(out.slice(at + 2 + own.length))) take(at + 2, at + 2 + own.length);
  }
  const by = "world's "; // a form the world starts itself, by its name
  for (const o of odd) for (let at = out.indexOf(by + o); at >= 0; at = out.indexOf(by + o, at + 1)) take(at + by.length, at + by.length + o.length);
  const cut = out.indexOf('…');
  if (cut >= 0) {
    cut: for (const [lead, own] of [[': ', said], [by, odd]]) for (let at = out.indexOf(lead); at >= 0 && at + lead.length < cut; at = out.indexOf(lead, at + 1)) {
      if (own.some((o) => o.startsWith(out.slice(at + lead.length, cut)))) { take(at + lead.length, cut + 1); break cut; }
    }
  }
  // Read with the authors' words taken out and as it came: taking some out can leave a name that is no longer whole. More than one `next:` left is not the
  // world's alone, which writes one. `, or `: the wait it adds to a step (needs.rs `with_wait`).
  const lastOf = (t) => t.slice(t.lastIndexOf(NEXT) + NEXT.length).trim();
  const theirs = (step) => !step || step.endsWith('…') || odd.some((o) => step.includes(o)) || [...said, ...odd].some((own) => own.split(NEXT).slice(1).some((s) => step.split(', or ').some((x) => beginsAs(x, s.trim()))));
  if (out.includes(NEXT) && (out.indexOf(NEXT) !== out.lastIndexOf(NEXT) || theirs(lastOf(out)) || theirs(lastOf(clean)))) {
    const from = out.indexOf(NEXT), words = put(whole(out.slice(from)));
    out = `${out.slice(0, from).replace(/[;\s]+$/, '')}${words && from > 0 ? '; ' : ''}${words}`;
  }
  return whole(out).trim();
}

/** The next step in `sentDetail`'s words, `''` for none: the last, as the world puts its own (`answer_detail`). Its answer's own field comes first
 *  where it has one (`next-step.mjs`); a step that is no act (`rise`, `find another like it`) the world gives in words alone. */
export function stepIn(detail) {
  const said = String(detail ?? ''), at = said.lastIndexOf(NEXT);
  return at < 0 ? '' : said.slice(at + NEXT.length).trim();
}

/** Words a reader took from `sentDetail`'s (a next step it gives on as words), with each thing's name put back. */
export function namedAgain(text, rows) {
  const by = new Map([...rows].map((r) => [r.id, r]));
  return String(text).replace(/\bit \(([0-9a-f]{32}-\d+)\)/g, (all, id) => (by.get(id)?.name ? `${nameSaid(by.get(id).name)} (${id})` : all));
}

/** The most characters of the world's words for a wait: every one it writes fits, also with each name's id written out. */
const WAIT_MOST = 900;
/** The world's words `text` for why work waits, as a member reads them: names as in `readableDetail`, all in quotes, since a name in them is text
 *  another person chose: a `next:` in one is no next step of the world's. Whole; what is longer than `most` loses its middle, never its next step or its end. `''` for none. */
export function waitSaid(text, rows, most = WAIT_MOST) {
  const said = cleanName(text, Infinity);
  return said ? saidWords(middleOut(detailWith(said, rows, (r) => (r.name ? nameSaid(cleanName(r.name).replace(/next:/gi, 'next')) : 'it'), Infinity), most)) : '';
}
/** Where the world's own next step begins in its words for a wait, -1 for none: the first `next:` outside quotes, where a name stands. */
const stepAt = (text) => text.replace(/(?<=^|[\s(])(['"]).*?\1(?=$|[\s,;:.)])/g, (q) => ' '.repeat(q.length)).indexOf(NEXT);
/** `text` in at most `most` characters: its beginning, a mark, and its next step (`next: ...`, the first: behind it can stand older words with
 *  one of their own), or its end where it has none that fits. */
export function middleOut(text, most) {
  if (text.length <= most) return text;
  const from = stepAt(text), to = from < 0 ? -1 : text.indexOf('; ', from), step = from < 0 ? '' : text.slice(from, to < 0 ? undefined : to);
  const last = step && step.length < most * 0.8 ? `${step}${to < 0 ? '' : ' …'}` : text.slice(-Math.floor(most * 0.6)).replace(/^\S*\s/, '');
  return `${text.slice(0, most - last.length - 3).replace(/\s\S*$/, '')} … ${last}`;
}
/** What of a wait's words makes them news: without what changes with every try (which part it was, a spot in mm, how many were tried, for how
 *  long); a place's number stays. `step`: only its next step, `''` for none. */
export function waitKey(text, step = false) {
  const said = cleanName(text, Infinity), from = stepAt(said);
  return (step ? (from < 0 ? '' : said.slice(from).split('; ')[0]) : said).replace(/\ba minute has passed\b|\b\d+ minutes have passed\b/g, 'a time has passed')
    .replace(/\b[0-9a-f]{2}:\d+\b|\bplace \d+|-?\d+(?:\.\d+)?/g, (m) => (m.startsWith('place') ? m : '#'));
}

function detailWith(text, rows, nameOf, most = SAID_MOST) {
  const all = [...rows];
  const is = (id, b, n) => typeof id === 'string' && id.startsWith(b) && id.endsWith(`-${n}`);
  return String(text).slice(0, most)
    .replace(/(\d+) µm/g, (_, n) => `${(Number(n) / 1e6).toFixed(2)} m`)
    .replace(/\b([0-9a-f]{2}):(\d+)\b/g, (short, b, n) => {
      const hit = all.filter((r) => is(r.id, b, n) || is(r.soul, b, n));
      if (!hit.length) return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(short) ? short : `${UNKNOWN_HERE} (${short})`;
      const named = hit.slice(0, 3).map((r) => `${nameOf(r)} (${r.id})`);
      return [...named, ...(hit.length > 3 ? ['another'] : [])].join(' or ');
    });
}

/**
 * The next step after refused act `r` (its receipt: `verbs`, `target`, `answers`) when it is an activity's to give:
 * held by an activity (`resource-blocked`), leave it first, never another offer that is refused too; an activity's
 * own verb refused `together.too-far`, walk up to the thing it is played at or to the Soul who offered it (never to
 * the activity's node), and any other refusal of one has none (null). `undefined`: not an activity's, for the offers.
 * `rows`: the copy's rows by id; `logged`: the events this daemon kept.
 */
export function activityTry(r, { rows, logged }) {
  const target = String(r.target ?? '').split(' ')[0], reason = r.answers.at(-1)?.reason;
  if (reason === 'resource-blocked') {
    const held = logged.findLast((x) => (x.kind === 'together' || x.kind === 'carry') && ID.test(String(x.offer ?? '')));
    return { command: held ? `leave ${held.offer}` : 'find activity', why: 'this body is held by an activity: `leave <its id>` first (`find activity` lists them)' };
  }
  if (!r.verbs.some((v) => String(v).startsWith('activity:'))) return undefined;
  if (reason !== 'together.too-far') return null;
  const parent = rows.get(target)?.parent;
  const at = parent && !/(^|:)ground$/.test(String(rows.get(parent)?.kind ?? '').split('@')[0]) ? parent : null;
  const to = at ?? logged.findLast((x) => x.offer === target && ID.test(String(x.from ?? '')))?.from;
  return to ? { act: `walk:${to}`, name: 'walk', checked: 'unknown', why: at ? 'walk to the thing it is played at, then accept again' : 'walk up to the Soul who offered it, then accept again' } : null;
}

/**
 * soulsimulation/soulsimulation#9169: the next step after refused act `r` on an activity this Soul is in itself (its own
 * crew): never a walk to it, which mends nothing. When the world's words name where another of its members must stand
 * (`Bo (<id>) stands 2209 mm from ..; next: stand at (5114, 7328) mm`), only that Soul can: the step is to tell it so, with
 * the walk it sends. The world names a carrier by its role too (`the back stands 18806 mm from ..`, `the side carrier <id> stands ..`).
 * Null otherwise (this Soul's own place is `standTry`'s); `undefined`: not an activity it is in.
 */
export function crewTry(r, { rows, mine }) {
  const row = rows.get(String(r.target ?? '').split(' ')[0]);
  if (!row?.members?.some((m) => mine.includes(m.body) || mine.includes(m.soul))) return undefined;
  const said = /(?:\(([0-9a-f]{32}-\d+)\)|\bthe (front|back)|\bthe side carrier ([0-9a-f]{32}-\d+)) stands .*next: stand at \((-?\d+), (-?\d+)\) mm/.exec(String(r.answers.at(-1)?.detail ?? ''));
  const other = said && row.members.find((m) => (said[2] ? String(m.role).replace(/^.*:/, '') === said[2] : m.body === (said[1] ?? said[3])));
  const who = other && !mine.includes(other.body) && !mine.includes(other.soul) ? rows.get(other.body) : null;
  if (!who?.name) return null;
  const called = nameSaid(who.name);
  return { command: `say --to ${nameArg(who.name, other.body)} "Please walk ${Number(said[4]) / 1000},${Number(said[5]) / 1000}: your place is there"`, name: 'say', checked: 'unknown',
    why: `${called} has to stand there, not you: tell ${called}, and once ${called} is there send yours again` };
}

/**
 * soulsimulation/soulsimulation#9169: the next step after a refusal that gives this Soul's own place to stand as a fact (`stand`, the
 * answer's field 9): the walk there on the ground, then the same act. Null for a place that is no walk on the ground: a seat that
 * carries this Soul there, or a node that is not the ground. `command`: the command it was sent by, said again in `then` when the
 * world says the same act goes from there.
 */
export function standTry(stand, { rows, command = null }) {
  if (!stand || stand.carried || !Array.isArray(stand.at) || !/(^|:)ground$/.test(String(rows.get(stand.on)?.kind ?? '').split('@')[0])) return null;
  const [x, z] = [stand.at[0], stand.at[2]].map((um) => Math.round(um / 1000) / 1000);
  return { act: `walk:${x},${z}`, name: 'walk', checked: 'unknown', ...(stand.again && command ? { then: command } : {}), why: `you have to stand there: walk there${stand.again ? ', then send yours again' : ''}` };
}

/** The world's refusals of an act that names no thing where it needs one: a move's, and a form's. */
const NO_THING = new Set(['move.no-target', 'intent.not-a-form-on-a-node']);

/**
 * soulsimulation#8277: the next step after refused act `r` when the world read no thing in it: the first act of its list
 * that does name one, else its first act on the nearest thing that offers it (`nearest(word)`: `{act, name}` or null),
 * else a find of it. `undefined`: another refusal, or every act names its thing.
 */
export function namedTry(r, { nearest }) {
  if (!NO_THING.has(r.answers.at(-1)?.reason)) return undefined;
  const words = r.verbs.map((v) => String(v).replace(/^.*:/, '')), targets = String(r.target ?? '').split(' ');
  if (!words.length || words.every((_, k) => targets[k])) return undefined;
  const k = targets.findIndex((t) => ID.test(t));
  if (k >= 0 && words[k]) return { act: `${words[k]}:${targets[k]}`, name: words[k], checked: 'unknown', why: 'an act beside it named no thing: send the one that does' };
  const near = nearest(words[0]);
  if (near) return { act: near.act, name: near.name, checked: 'unknown', why: `${words[0]} needs the thing it is done to: the nearest that offers it` };
  return { command: `find ${words[0].replace(/_/g, ' ')}`, name: 'find', checked: 'unknown', why: `${words[0]} needs the thing it is done to: find one, then act ${words[0]}:<id>` };
}

/**
 * soulsimulation/soulsimulation#8531: the next step after refused act `r` whose thing is not in the world (`thing-missing`:
 * gone since it was seen, a loaf quartered then asked to be bitten, or an id that never was): the same act on the nearest thing that offers
 * it (`nearest(word)`: `{act, name}` or null), else a find of it. `undefined`: another refusal.
 *
 * `shut(id)`: a thing the refused act named that the copy still shows in a container closed to this Soul: the container's own
 * act on what is in it (`{act, name, in, sees, checked}`), or null. It comes first, with the act again after it where the
 * container then shows what is in it (`sees`).
 */
export function goneTry(r, { nearest, shut = () => null }) {
  if (r.answers.at(-1)?.reason !== 'thing-missing') return undefined;
  const word = String(r.verbs[0] ?? '').replace(/^.*:/, '');
  if (!word) return null;
  const args = Object.entries(r.args ?? {}), target = String(r.target ?? '').split(' ')[0];
  const shutIn = [target, ...args.map(([, v]) => v)].filter((v) => typeof v === 'string' && ID.test(v)).map((id) => shut(id)).find(Boolean);
  if (shutIn) {
    const again = args.every(([, v]) => typeof v === 'string' && /^[\w.:,@+-]+$/.test(v)) ? `${word}:${target}${args.map(([k, v]) => ` ${k}=${v}`).join('')}` : null;
    return { act: shutIn.act, name: shutIn.name, checked: shutIn.checked, ...(shutIn.sees && again ? { then: again } : {}),
      why: `the thing ${word} was asked of is in ${shutIn.in}, which is closed to you: ${shutIn.name} is its own act for what is in it` };
  }
  const near = nearest(word);
  if (near) return { act: near.act, name: near.name, checked: 'unknown', why: `the thing ${word} was asked of is not in the world: the nearest that offers it` };
  return { command: `find ${word.replace(/_/g, ' ')}`, name: 'find', checked: 'unknown', why: `the thing ${word} was asked of is not in the world: find one, then act ${word}:<id>` };
}

/**
 * soulsimulation/soulsimulation#8826: the next step after a set-down `r` (its `command`, as it was sent)
 * refused because the place is past the body's reach (`out-of-reach`): walk to the thing or place named, then the same
 * set-down again. From the reason alone: a spot the world names is in its words, for the Soul to read. `in` and
 * `middle` of a place drawn as an area put the thing in its middle, and a walk to the place ends just inside its edge:
 * there the walk is to the middle (`middle(id)`, [x, z] metres, from the copy's outline; null for anything else). Null
 * for one that named nothing to walk to, and for such a place on another storey (`middle` says false): a point names no
 * storey, so a walk there ends on the Soul's own. `undefined` for any other refusal.
 */
export function putTry(r, { middle = () => null } = {}) {
  const [op, , word, anchor] = String(r?.command ?? '').split(' ');
  if (op !== 'set-down' || r.answers?.at(-1)?.reason !== 'out-of-reach') return undefined;
  if (!ID.test(String(anchor ?? ''))) return null;
  const at = ['in', 'middle'].includes(word) ? middle(anchor) : null;
  if (at === false) return null;
  const to = at?.join() ?? anchor;
  return { act: `walk:${to}`, name: 'walk', checked: 'unknown', then: r.command, why: 'a thing is put down only within reach: walk there first, then the same set-down' };
}

/** The refusals of an amount the act moves: too little in a thing, or no room in one (soulsimulation/soulsimulation#8531). */
const AMOUNT = new Set(['not_enough', 'no_room']);

/**
 * soulsimulation/soulsimulation#8631: the next step after refused act `r` (its receipt) on an amount (`not_enough`,
 * `no_room`): only the way the world's words name (its detail's last `next:`), never another of the thing's offers,
 * which may be refused the same way now (a full pool's `catch` when the creel is full too). The world names a way that
 * is not refused now (soulsimulation/soulsimulation#8536): a form of this thing (`release`) is that act, then the act
 * again; any other way (another kind's act, another thing like it) is `{next}`. `offers`: the thing's offers. Null when
 * the words name none; `undefined` for any other refusal.
 */
export function amountTry(r, offers) {
  if (!AMOUNT.has(r?.answers?.at(-1)?.reason)) return undefined;
  const next = stepIn(r.answers.at(-1)?.detail);
  if (!next) return null;
  const target = String(r.target ?? '').split(' ')[0], verb = String(r.verbs?.[0] ?? '').replace(/^.*:/, '');
  const own = (offers ?? []).find((o) => o.name === next && o.act === `${next}:${target}`);
  if (own) return { act: own.act, name: own.name, checked: 'unknown', then: `${verb}:${target}`, why: `the world's way on: ${next}, then send it again` };
  return { next };
}

/** A walk that ended with no way to its goal, by its reason; any other end is its own Soul's (a stop, a newer move). */
const NO_WAY = /^walk\.(blocked|stopped-short|no-ground-there|top-too-high)$|spot-none-(free|near)$|no-way$|unreachable$/;
/** How long a walk that did not mend a refusal keeps its thing from being named again. */
const TRIED_MS = 600_000;

/**
 * soulsimulation/soulsimulation#8122: the things this Soul walked to after act `r` (its receipt) was first refused as it is now, each
 * with what came of it (`there`, `no way`): Map id → that. Going to one of them again changes nothing. `receipts`: this
 * Soul's, oldest first. Read back from `r` to the act's last success, `TRIED_MS` at most; a walk from before the first
 * refusal says nothing of it.
 */
export function walkedFor(r, receipts) {
  const same = (x) => x.verbs?.[0] === r.verbs?.[0] && x.target === r.target, end = (x) => x.answers?.at(-1);
  const since = Date.parse(r.sentAt) - TRIED_MS, tried = new Map();
  let after = [];
  for (const x of [...receipts].filter((x) => x.sequence < r.sequence).reverse()) {
    if (Date.parse(x.sentAt) < since) break;
    if (same(x)) {
      if (end(x)?.reason !== end(r)?.reason) break;
      for (const [id, how] of after) if (!tried.has(id)) tried.set(id, how);
      after = [];
    } else if (/(^|:)walk$/.test(String(x.verbs?.[0] ?? '')) && ID.test(x.target ?? '')) {
      const how = end(x)?.answer === 'receipt' ? 'there' : NO_WAY.test(end(x)?.reason ?? '') ? 'no way' : null;
      if (how) after.push([x.target, how]);
    }
  }
  return tried;
}

/**
 * soulsimulation/soulsimulation#8185: the next step after refused act `r` (its receipt) whose argument the world selects
 * found none (`thing.none-selected`, its detail `<argument>: <what it looked for and where>: none; next: ...`): a take of
 * the nearest thing of the selector's kind, when the copy has one that offers it, else `find <the kind's words>`, then
 * the act again, for a selector over what is in hand or near (`in: held`, `here`). For one near (`here`), a nearest that
 * offers no take now (a tap) is walked to by its id (#8122): a `find` would name what the copy already holds; but only
 * for an act on a thing in this Soul's hand (`inHand`), or one whose first step walks back to its thing: at a planter
 * that stands, the bin walked to is near and the planter out of reach, and so on without end. One this
 * Soul has walked to for this act already (`walked`) gives way to the next, and with none left the `find` says which
 * were tried. For one over the thing's own
 * children or its parent's (`this`, `parent`) null, as for a selector with no kind: the world's words say what to do.
 * Never a sibling act of the same thing: the thing missing is another. `entry`: the refused thing's kind
 * entry; `nearest(kinds, passed)`: the nearest thing in the copy of one of `kinds`, none of the ids `passed`, how far it
 * is and its take (`{ id, metres, take }`, `take` an offer or null), or null; `walked(kinds)`: those of them it walked to
 * (`walkedFor`); `inside(kinds)`: one of them in the refused thing itself, by its id: with no other known, nothing is
 * looked for to put there (soulsimulation/soulsimulation#10067). `undefined` when `r` is no such refusal; null when the selector names no kind (the world's
 * words say what to do).
 */
export function selectedTry(r, entry, { nearest, walked = () => new Map(), inside = () => undefined, inHand = false }) {
  const last = r?.answers?.at(-1);
  if (last?.reason !== 'thing.none-selected') return undefined;
  const verb = String(r.verbs?.[0] ?? '').replace(/^.*:/, ''), target = String(r.target ?? '').split(' ')[0];
  // the argument's name leads the detail (a world before #8185 gave it alone)
  const key = /^\s*([^\s:]+)/.exec(String(last.detail ?? ''))?.[1];
  // soulsimulation/soulsimulation#10067: the world says which kinds would do and where it takes one from (`step.find`); a
  // world that sends no such step is read from the kind's entry
  const told = last.step?.find;
  const select = told ? { in: told.set, kind: told.kinds } : entry?.forms?.[verb]?.takes?.[key]?.select, kind = select?.kind;
  // Only a thing in hand or near is found by taking one (`held`, `here`). One the selector looks for in the thing itself
  // or beside it (an ash hearth's bucket, `this`) is not, and a take would be refused again: the world's words stand.
  if (select?.in !== 'held' && select?.in !== 'here') return null;
  // `here` measured from the thing itself (`anchor: this`, a cord's board): going near one is no help either.
  if (select.in === 'here' && select.anchor === 'this') return null;
  const kinds = (Array.isArray(kind) ? kind : [kind]).filter((k) => typeof k === 'string' && k);
  if (!kinds.length) return null;
  // soulsimulation/soulsimulation#8122: the world says none is out anywhere in it: no find, no take; its words stand
  if (/\bis out anywhere in this world\b/.test(String(last.detail ?? ''))) return null;
  const again = `${verb}:${target}`, words = kindWords(kinds[0]), goes = select.in === 'here' && (inHand || entry?.forms?.[verb]?.steps?.[0]?.step === 'walk_to');
  const tried = goes ? walked(kinds) : new Map(), near = nearest(kinds, tried);
  if (near?.take) return { act: near.take.act, name: near.take.name, checked: 'unknown', then: again, why: `it needs a ${words}: take this one, then send it again` };
  const any = kinds.map(kindWords).join(' or ');
  if (near && goes) return { act: `walk:${near.id}`, name: 'walk', checked: 'unknown', then: again, why: `it needs a ${any} near you: walk to ${near.id}, the ${tried.size ? 'next ' : ''}nearest (${Math.round(near.metres)} m in a straight line), then send it again` };
  const there = near || select.in !== 'held' ? undefined : inside(kinds);
  if (there) return { next: 'choose another act', why: `the ${any} you know of, ${there}, is in it already` };
  if (tried.size) return { command: `find ${words}`, name: 'find', checked: 'unknown', then: again, why: `it needs a ${any} near you, and none you know of is left to try: ${[...tried].map(([id, how]) => `${id} (${how === 'there' ? 'you went there' : 'no way there'})`).join(', ')}. Go near another one, then send it again` };
  return { command: `find ${words}`, name: 'find', checked: 'unknown', then: again, why: `it needs a ${words}: find one, take it or go near it, then send it again` };
}

/** The world's refusals for hands that hold something: none free, or not every one empty. */
const HANDS_FULL = new Set(['no_free_hand', 'hand_not_empty']);

/**
 * soulsimulation/soulsimulation#8122: the next step after refused act `r` for full hands (`no_free_hand`,
 * `hand_not_empty`), where the world's words say to put down what is held: the set-down of a thing this Soul's body
 * holds (`held`: their ids, as the copy has them), then the act again. Null when the copy shows nothing in hand (the
 * hands are on a crew's load: the world's words name the leave), so those words stand. `undefined`: another refusal.
 */
export function fullHandsTry(r, { held }) {
  const last = r?.answers?.at(-1);
  if (!HANDS_FULL.has(last?.reason)) return undefined;
  if (!held.length || !/next: put down what you hold/.test(String(last.detail ?? ''))) return null;
  const verb = String(r.verbs?.[0] ?? '').replace(/^.*:/, ''), target = String(r.target ?? '').split(' ')[0];
  return { command: `set-down ${held[0]} here`, name: 'set-down', checked: 'unknown', then: `${verb}:${target}`, why: 'your hands are full: put this down, then send it again' };
}

/** How many hands a carried thing takes (its kind's `motion.how`); any other motion is not carried by one Soul. */
const CARRIED = { one_hand: 1, two_hands: 2 };
/** A body's row: one with a Soul, or of a body's kind. */
const isBody = (x) => x?.soul != null || String(x?.kind ?? '').split('@')[0].endsWith(':body');

/** A crew activity's field (sim `carry::grips::F_GRIPS`): `{2: load, 3: phase, 6: [{1: body, 4: [hand, hand]}, ...]}`. */
const F_GRIPS = 6;
/** The phase of a crew's holds once its load is let go (sim `carry::grips::RELEASED`). */
const RELEASED = 'souls:released';
/** An id field's value (`[scope bytes, counter]`) as the copy's id text. */
const idOf = (v) => (Array.isArray(v) && v[0] instanceof Uint8Array ? `${Buffer.from(v[0]).toString('hex')}-${v[1]}` : null);

/**
 * soulsimulation/soulsimulation#8867: how many of body `me`'s hands are on a crew's load, as the world counts them
 * (sim `slots::hands::on_load`): a crew `me` is a member of whose holds name `me`, not let go, with the load in the crew's
 * slot or the crew's node under it (a part held up). A grip takes two hands, or one where its two hand points are one.
 * The load is no child of the body, so its hands looked free here while the world refused the act for them.
 */
export function handsOnLoad(all, me) {
  for (const crew of all) {
    const n = handsOnCrew(crew, all, me);
    if (n) return n;
  }
  return 0;
}

/** `handsOnLoad` for the one crew `crew` (its row): how many of body `me`'s hands are on its load. */
export function handsOnCrew(crew, all, me) {
  if (!crew?.members?.some((m) => m.body === me)) return 0;
  const g = crew.fields?.get(F_GRIPS) ?? crew.fields?.get(BigInt(F_GRIPS));
  if (!(g instanceof Map)) return 0;
  const at = (n) => g.get(n) ?? g.get(BigInt(n)), load = idOf(at(2)), holds = at(6);
  if (!load || at(3) === RELEASED || !Array.isArray(holds)) return 0;
  if (crew.parent !== load && !all.some((x) => x.id === load && x.parent === crew.id && (x.slot === undefined || x.slot === 1))) return 0;
  const mine = holds.find((h) => h instanceof Map && idOf(h.get(1) ?? h.get(1n)) === me);
  const hands = mine && (mine.get(4) ?? mine.get(4n));
  if (!Array.isArray(hands) || hands.length !== 2) return 0;
  return String(hands[0]) === String(hands[1]) ? 1 : 2;
}

/**
 * What a hand rule's `try` must know, read from the copy's `rows` (`entryOf(row)`: its kind's entry), for this Soul's
 * body `me` and thing `target`: `free`, how many of the body's two hands hold nothing (a thing carried in two hands
 * fills both; a crew's load, the hands its grip takes, `handsOnLoad`); `taken`, whether another body has the target in
 * hand; `open(slot)`, whether slot `slot` of the target has room for a body (one seated there whose slot the copy does
 * not say counts as in it); `room(slot)`, the same as what the copy knows: `'free'`, `'taken'` (the bodies it places in
 * the slot fill it), `'unknown'` (only with a body whose slot it does not say), or `undefined` where the kind has no
 * such slot.
 */
export function handsAt(rows, me, target, entryOf) {
  const all = [...rows.values()], up = rows.get(rows.get(target)?.parent), slots = entryOf(rows.get(target))?.slots ?? {};
  const used = all.filter((x) => x.parent === me).reduce((n, x) => n + (CARRIED[entryOf(x)?.motion?.how] ?? 1), 0) + handsOnLoad(all, me);
  return {
    free: Math.max(0, 2 - used), taken: isBody(up) && up.id !== me,
    open: (slot) => {
      const n = Object.keys(slots).indexOf(slot) + 1;
      return n > 0 && all.filter((x) => x.parent === target && isBody(x) && (x.slot === undefined || x.slot === n)).length < (slots[slot].most ?? 1);
    },
    room: (slot) => {
      const n = Object.keys(slots).indexOf(slot) + 1, most = slots[slot]?.most ?? 1;
      if (n < 1) return undefined;
      const on = all.filter((x) => x.parent === target && isBody(x)), there = on.filter((x) => x.slot === n).length;
      return there >= most ? 'taken' : there + on.filter((x) => x.slot === undefined).length >= most ? 'unknown' : 'free';
    },
  };
}

/** The body other than `me` (this Soul's body) whose hand holds thing `thing`, by its id, or null: the thing's parent row
 *  is a body's (worldd's `holder_other_than`). Its holder alone gives it on; a take by another is no next step. */
export function holderOf(rows, me, thing) {
  const up = rows.get(rows.get(thing)?.parent);
  return isBody(up) && up.id !== me ? up.id : null;
}

/** The offer of `offers` whose form (its thing's kind `entry`) puts the thing itself in the actor's hand, by its effect
 *  and not its name, when `free` hands are enough for its `hand` needs; else null. */
export const takeOf = (entry, offers, free) => offers.find((o) => {
  const f = entry?.forms?.[o.form];
  return (f?.effects ?? []).some((e) => e?.change === 'reparent' && e.what === 'this' && e.into === 'actor_hand')
    && free >= 1 && !((f.needs ?? []).some((n) => n?.need === 'hand' && n.empty) && free < 2);
}) ?? null;

/** The act (`{act, name}`) that puts thing `id` of kind `entry` in this Soul's hand with `free` hands free: its own take
 *  (`takeOf` its `offers`), else the body's `pick_up` of one its kind says is carried (a bass guitar has no take of its
 *  own, soulsimulation/soulsimulation#10067). Null when neither is one, or too few hands are free. */
export function intoHand(id, entry, offers, free) {
  const take = takeOf(entry, offers, free);
  if (take) return { act: take.act, name: take.name };
  return CARRIED[entry?.motion?.how] <= free ? { act: `pick_up ${id}`, name: 'pick_up' } : null;
}

/**
 * soulsimulation/soulsimulation#8186: the next step after refused act `r` by a hand rule, read from the refused form in
 * the thing's kind `entry`, never from the detail's words: its holder's (`not-permitted` on `who: holder`, or
 * `not_held`), a take of the thing (`takeOf`), else the body's `pick_up` of one its kind says is carried; on a vehicle,
 * whose holder sits where it is driven from (`vehicle.drive`), the act that seats the body there; and another kind in
 * hand (`not_holding_kind`, the form's `hand` need `holds`), the thing's own form that puts one there where that form is
 * for a role this Soul holds (`holds(link)`; a card table's `draw_a_hand` for its player, soulsimulation#9215; never a
 * shelf's `take`, which only undoes the putting back it was refused), else a take of the nearest or `find <its words>`.
 * Then the act again. Null, so the world's own words stand, where that step would be refused too: the thing in another
 * body's hand, the seat taken, no hand free; and where `not_held` is about an argument (`held_by_actor` with a `thing`:
 * a shelf's `leave`), which a take of the shelf's own thing would not answer. `offers`: the thing's own (`{name, form,
 * act}`); `nearest(kinds)`: as `selectedTry` reads it; `hands`: `handsAt`'s. `undefined`: no hand rule's refusal.
 */
export function handTry(r, entry, { offers, nearest, hands, holds: held = () => false }) {
  const reason = r?.answers?.at(-1)?.reason, verb = String(r?.verbs?.[0] ?? '').replace(/^.*:/, ''), target = String(r?.target ?? '').split(' ')[0];
  const form = entry?.forms?.[verb], again = `${verb}:${target}`;
  if (reason === 'not_held' || (reason === 'not-permitted' && form?.who === 'holder')) {
    if (hands.taken) return null;
    const drive = reason === 'not-permitted' ? entry?.vehicle?.drive : undefined;
    if (typeof drive === 'string') {
      const seats = (o) => (entry.forms?.[o.form]?.effects ?? []).some((e) => e?.change === 'reparent' && e.what === 'actor' && e.into === drive);
      const o = hands.open(drive) ? offers.find(seats) : null;
      return o ? { act: o.act, name: o.name, checked: 'unknown', then: again, why: `whoever sits in its ${drive} drives it: ${o.name} first, then send it again` } : null;
    }
    if (reason === 'not_held' && (form?.needs ?? []).some((n) => n?.need === 'held_by_actor' && n.thing)) return null;
    const take = intoHand(target, entry, offers, hands.free);
    if (!take) return null;
    return { ...take, checked: 'unknown', then: again, why: 'only whoever holds it may: take it first, then send it again' };
  }
  if (reason !== 'not_holding_kind') return undefined;
  // (the kinds as the world told them, #10067; else as the kind's entry has them)
  const holds = r.answers.at(-1).step?.find?.kinds ?? (form?.needs ?? []).find((n) => n?.need === 'hand' && n.holds)?.holds;
  const kinds = (Array.isArray(holds) ? holds : [holds]).filter((k) => typeof k === 'string' && k);
  if (!kinds.length || hands.free < 1) return null;
  const words = kindWords(kinds[0]), role = (o) => linkOf(entry?.forms?.[o.form]);
  const makes = (o) => role(o) !== null && held(role(o)) && (entry.forms[o.form].effects ?? []).some((e) => e?.change === 'create' && e.into === 'actor_hand' && kinds.includes(e.kind));
  const made = offers.find(makes);
  if (made) return { act: made.act, name: made.name, checked: 'unknown', then: again, why: `it needs a ${words} in hand: ${made.name} here gives you one, then send it again` };
  const near = nearest(kinds);
  if (near?.take) return { act: near.take.act, name: near.take.name, checked: 'unknown', then: again, why: `it needs a ${words} in hand: take this one, then send it again` };
  return { command: `find ${words}`, name: 'find', checked: 'unknown', then: again, why: `it needs a ${words} in hand: find one, take it, then send it again` };
}

/** A kind's own words, as an agent would say them, letters and digits alone: `eden:watering_can` → `watering can`. */
export const kindWords = (kind) => String(kind).split('@')[0].split(':').at(-1).replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

/**
 * soulsimulation#8451: the next step after a refused join (act `r` is the enter form of one of `entry`'s roles): only
 * what the refusal itself says next (its detail's `next:`), as `{next}`, else null; never another of the thing's offers
 * (a `leave_<role>` the Soul does not hold). `undefined`: not a role's join.
 */
export function joinTry(r, entry) {
  const form = String(r?.verbs?.[0] ?? '').replace(/^.*:/, '');
  if (!form || !rolesOf(entry).some((x) => x.enter === form)) return undefined;
  const next = stepIn(r.answers?.at(-1)?.detail);
  return next ? { next } : null;
}

/**
 * souls#7920: what a refused move (`r`: walk, sit, lie or rise) on thing `row` (its kind's `entry`) may suggest about
 * its roles. `foreign`: the forms of each role no body of `mine` holds (its enter, its exit and its holder's acts),
 * which a move's suggestion never names: they point to another role's part, away from what the move was for. `join`:
 * when the thing has roles and `mine` holds none, the `join <id>` that takes the Soul to its place, else null. Null
 * when `r` is no move or the thing has no roles.
 */
export function moveRoles(r, row, entry, { mine }) {
  if (!moveFormOf(r?.verbs?.[0]) || !row) return null;
  const roles = rolesOf(entry);
  if (!roles.length) return null;
  const holds = (role) => Object.entries(row.linked ?? {}).some(([k, v]) => k.replace(/^[^:]*:/, '') === role && v.some((b) => mine.includes(b)));
  const held = roles.filter((x) => holds(x.role)), formsOf = (x) => [x.enter, x.exit, ...(x.acts ?? [])];
  const own = new Set(held.flatMap(formsOf)), foreign = new Set(roles.filter((x) => !held.includes(x)).flatMap(formsOf).filter((f) => !own.has(f)));
  return { foreign, join: held.length ? null : { command: `join ${row.id}`, name: 'join', checked: 'unknown', why: 'join takes the Soul to its place in the activity there' } };
}

/** The link a form's sender must hold (`who: {link}`: a player's, whose turn it is), or null for any other `who`. */
const linkOf = (form) => (form?.who && typeof form.who === 'object' ? form.who.link ?? null : null);
/** Whether a body of `mine` is at link `link` of thing `row`. */
export const holdsLink = (row, link, mine) => Object.entries(row?.linked ?? {}).some(([k, v]) => k.replace(/^[^:]*:/, '') === link && v.some((b) => mine.includes(b)));

/** soulsimulation#8796: whether this Soul may send `form` of thing `row`, by what it is to the thing: a form only a
 *  link's holder sends (a player's `leave`) is no next step for a Soul that is not one. */
export const mayBySelf = (form, row, mine) => { const link = linkOf(form); return link === null || holdsLink(row, link, mine); };

/**
 * soulsimulation#8796: the next step after refused act `r` that only a link's holder may send (`not-permitted`, the
 * form's `who: {link}`) on a thing with roles (`row`, its kind's `entry`), when no body of `mine` holds that link. The
 * link is a role: the join that takes it. It is not (whose turn it is): the thing's join for a Soul in none of its
 * roles, and nothing for a member, whose moment has not come. `plan(place)`: the join as the client would plan it now
 * (`joinPlan`; no place: a plain join); one it refuses (no free place) is no next step. `room(slot)`: what the copy
 * knows of a slot of the thing now (`handsAt`). `undefined`: no such refusal.
 */
export function memberTry(r, row, entry, { mine, plan, room = () => 'free' }) {
  if (r?.answers?.at(-1)?.reason !== 'not-permitted') return undefined;
  const link = linkOf(entry?.forms?.[String(r.verbs?.[0] ?? '').replace(/^.*:/, '')]), roles = rolesOf(entry);
  if (link === null || !roles.length) return undefined;
  if (holdsLink(row, link, mine)) return null;
  const role = roles.some((x) => x.role === link);
  if (!role && roles.some((x) => holdsLink(row, x.role, mine))) return null;
  const any = plan(), one = role && any?.role !== link ? plan(link) : any;
  if (!one || one.code) return null;
  // soulsimulation/soulsimulation#8122: the join's own act (the role's enter) may need a place free that is not the
  // role's own (a duet's seat needs the solo bench free too). One taken now on the copy, and the join would be refused:
  // no join is named, and that no place is free is said. Where the copy has a body in the thing and not its place, the
  // place may be taken and the words say no more than that. A need naming a place the kind lacks (`room`: undefined) is
  // the entry's fault and no taken place: the join is named as before, and the world answers.
  const enter = entry?.forms?.[roles.find((x) => x.role === one.role)?.enter];
  const needed = (enter?.needs ?? []).filter((n) => n?.need === 'slot_free' && typeof n.slot === 'string').map((n) => n.slot);
  const shut = needed.find((slot) => room(slot) === 'taken'), unsure = needed.find((slot) => room(slot) === 'unknown');
  if (shut) return { next: `no place at the ${one.word} is free to join now: its ${shut.replace(/_/g, ' ')} is taken` };
  if (unsure) return { next: `its ${unsure.replace(/_/g, ' ')} may be taken, and a join at the ${one.word} needs it free: look at it first` };
  return { command: `join ${row.id}${one === any ? '' : ` ${link}`}`, name: 'join', checked: 'unknown', why: `only the ${role ? link : one.role} at the ${one.word} may: join first` };
}

/** The need of a form that says how it moves its thing argument (`{need: moves, thing: {arg}, by}`), or undefined. */
const moves = (form) => (form?.needs ?? []).find((n) => n?.need === 'moves' && n.thing?.arg);

/**
 * soulsimulation#8796: the body's acts that move thing `thing` another way, after its act `r` was refused because the
 * thing is not moved so (`moves_by`: a `pick_up` of a table that is pushed), from the body's kind `entry`: `[{act,
 * name}]`, for the caller to keep one the rules pass. `undefined`: another refusal, or no thing named.
 */
export function movesTry(r, entry, thing) {
  if (r?.answers?.at(-1)?.reason !== 'moves_by' || !thing) return undefined;
  const need = moves(entry?.forms?.[String(r.verbs?.[0] ?? '').replace(/^.*:/, '')]);
  if (!need) return undefined;
  return Object.entries(entry.forms).filter(([, f]) => moves(f) && moves(f).by !== need.by).map(([name]) => ({ act: `${name}:${thing}`, name }));
}

/** The world's refusals of an act that was right when it was sent: what it was worked out on changed at that moment. */
export const CHANGED_MEANWHILE = new Set(['edit.stale', 'edit.body-stale', 'body-change-stale']);

/** What goes bare into a printed command: one word with nothing in it a shell or a plan reads as more. */
const BARE = /^[\w.:,@/+~-]+$/;

/** Refused act `r` as it was sent, to be given again: `{command}` where it was kept (a set-down), `{act}` for one act on
 *  one thing with no arguments; `{}` for any other (arguments, several acts, a word that does not go bare): then only
 *  words can say to send the same again. */
export function sameAgain(r) {
  if (r?.command) return String(r.command).split(' ').every((w) => BARE.test(w)) ? { command: r.command } : {};
  const act = `${String(r?.verbs?.[0] ?? '').replace(/^.*:/, '')}:${r?.target ?? ''}`;
  return !r?.args && r?.verbs?.length === 1 && r.target && BARE.test(act) ? { act } : {};
}

/** soulsimulation#8796: the next step after act `r` was refused because something there changed at the same moment (two
 *  Souls setting down at once, a set-down right after a walk): the same again, as it was sent (`r.command`, a set-down;
 *  else the act on its thing when it had no arguments). `undefined`: another refusal. */
export function againTry(r) {
  if (!CHANGED_MEANWHILE.has(r?.answers?.at(-1)?.reason)) return undefined;
  const name = String(r.verbs?.[0] ?? '').replace(/^.*:/, '');
  return { ...sameAgain(r), name, checked: 'unknown', why: 'something there changed at the same moment; nothing is wrong with what you sent: send the same again' };
}
