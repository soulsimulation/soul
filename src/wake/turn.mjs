// K52 (#6204; docs/design/multi-soul-director.md in soulsimulation/soulsimulation, sections 4 to 6): what one Soul's turn
// starts from, and the owner's wishes for it.
//
//   turn [--soul <id>]                 one answer of at most TURN_MOST bytes: who the Soul is (its SOUL.md), the
//                                      owner's wishes, the owner's open messages and the items handed or waiting for it
//                                      (with their ids), its plan, its open promises and goals, its next scheduled
//                                      items and the brief; it says what it left out and which command shows it
//   direct <Soul|all> "<words>"        keeps an owner's wish in each named Soul's folder
//   direct <Soul>                      lists that Soul's wishes
//   direct <Soul> --done <n> | --clear ends one wish, or all of them
//
// `turn` reads only its own Soul's folder, and takes what its daemon hands it (daemon.mjs `turn`), as any command of
// the turn does. Parts are trimmed largest first; the wishes, messages, items and wakes never are, and never the ids.
// A wish is not an item: it starts no turn. Its words are the owner's, kept apart from anything the world said.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runtimeOf } from '../home/home.mjs';
import { Refused } from '../match/match.mjs';
import { soulDirOf } from '../memory/memory.mjs';
import { planFile, readPlan, stateOf } from '../schedule/plan.mjs';
import { listed, readSchedule } from '../schedule/schedule.mjs';
import { withoutHead } from '../soul/memory-folder.mjs';
import { readWishes, WISHES_FILE, writeWishes } from './turns.mjs';

export const TURN_MOST = 6000, WISHES_MOST = 5, WISH_BYTES = 300;
/** The brief's share: the daemon builds it to fit (`most`), and one over it is left out for `look`. */
export const BRIEF_BYTES = 2400;
const SELF_BYTES = 1500, MEMORY_BYTES = 700, SCHEDULED_MOST = 5;
export const WISH_NOTE = 'your owner\'s own words to this Soul, until they end them; how to carry them out is this Soul\'s to decide';

const bytes = (v) => Buffer.byteLength(JSON.stringify(v));
const textOf = (file) => { try { return readFileSync(file, 'utf8').trim(); } catch { return null; } };
/** `text` cut to at most `most` bytes, at a character's end. */
function clip(text, most) {
  if (Buffer.byteLength(text) <= most) return text;
  return `${Buffer.from(text).subarray(0, most - 3).toString('utf8').replace(/�+$/, '')}…`;
}

/** The wishes as `turn` and `direct` show them. */
const shownWishes = (wishes) => wishes.map(({ n, words, at }) => ({ n, words, at }));

/**
 * The turn's answer from the daemon's `turn` read (`answer`) and the Soul's own folder `dir`: at most `most` bytes.
 * Optional parts go largest first while it is over; if the parts that never go are over alone, the words of the
 * messages and items are cut, never their ids.
 */
export function turnOf({ home, soul, name = null, answer, now = Date.now(), most = TURN_MOST }) {
  const leftOut = [], dir = soulDirOf(home, soul);
  const wishes = shownWishes(readWishes(dir).wishes);
  const self = textOf(join(dir, 'SOUL.md'));
  const memo = (file) => { const t = withoutHead(textOf(join(dir, 'memory', file)) ?? '').trim(); return t ? { text: t, cut: Buffer.byteLength(t) > MEMORY_BYTES } : null; };
  const promises = memo('promises.md'), goals = memo('goals.md');
  let marks = {};
  try { marks = JSON.parse(readFileSync(runtimeOf(home, soul).state, 'utf8')).schedule?.marks ?? {}; } catch { /* no daemon state yet */ }
  const waiting = listed(readSchedule(join(dir, 'memory', 'schedule.md')), marks, now).entries.filter((e) => e.status === 'waiting');
  const plan = stateOf(readPlan(planFile(home, soul)));
  if (self && Buffer.byteLength(self) > SELF_BYTES) leftOut.push({ part: 'self', cut: true, show: `souls/${soul}/SOUL.md in the home` });
  for (const [part, m] of [['promises', promises], ['goals', goals]]) if (m?.cut) leftOut.push({ part, cut: true, show: `souls/${soul}/memory/${part}.md in the home` });
  if (waiting.length > SCHEDULED_MOST) leftOut.push({ part: 'scheduled', cut: true, more: waiting.length - SCHEDULED_MOST, show: 'rule' });

  // In the order a turn reads them: who, the owner's wishes, what waits for it, what it was doing, then the room.
  const out = {
    ok: true, soul: { id: soul, ...(name ? { name } : {}) }, connected: answer.connected ?? null,
    ...(wishes.length ? { wishes: { from: 'your owner', note: WISH_NOTE, words: wishes } } : {}),
    open: answer.open ?? [], items: answer.items ?? [], ...(answer.wakes?.length ? { wakes: answer.wakes } : {}),
    ...(answer.inbox ? { inbox: answer.inbox } : {}),
    ...(self ? { self: clip(self, SELF_BYTES) } : {}),
    ...(plan ? { plan } : {}),
    ...(promises ? { promises: clip(promises.text, MEMORY_BYTES) } : {}),
    ...(goals ? { goals: clip(goals.text, MEMORY_BYTES) } : {}),
    ...(waiting.length ? { scheduled: waiting.slice(0, SCHEDULED_MOST) } : {}),
    ...(answer.missed ? { missed: answer.missed } : {}),
    ...(answer.brief ? { brief: answer.brief } : {}),
    ...(answer.changed ? { changed: answer.changed } : {}),
  };
  if (out.brief && bytes(out.brief) > BRIEF_BYTES) { delete out.brief; leftOut.push({ part: 'brief', show: 'look' }); }
  const SHOW = { self: `souls/${soul}/SOUL.md in the home`, plan: 'plan', promises: `souls/${soul}/memory/promises.md in the home`,
    goals: `souls/${soul}/memory/goals.md in the home`, scheduled: 'rule', brief: 'look', changed: 'look', missed: 'rule', inbox: 'pending' };
  const tail = () => ({ ...(leftOut.length ? { left_out: leftOut } : {}), next: nextOf(out), at: answer.at ?? null });
  const size = () => bytes({ ...out, ...tail() });
  while (size() > most) {
    const part = Object.keys(SHOW).filter((k) => k in out).sort((a, b) => bytes(out[b]) - bytes(out[a]))[0];
    if (!part) break;
    delete out[part];
    for (let k = leftOut.length - 1; k >= 0; k--) if (leftOut[k].part === part) leftOut.splice(k, 1);
    leftOut.push({ part, show: SHOW[part] });
  }
  // Still over: the messages', items' and wakes' words are cut (their ids stay); `pending` shows them whole.
  for (let at = 400; size() > most && at >= 40; at = Math.floor(at / 2)) {
    for (const k of ['open', 'items', 'wakes']) out[k] &&= out[k].map((x) => Object.fromEntries(Object.entries(x).map(([f, v]) => [f, typeof v === 'string' && f !== 'id' && f !== 'item' && f !== 'qid' ? clip(v, at) : v])));
    if (!leftOut.some((l) => l.part === 'words')) leftOut.push({ part: 'words', cut: true, show: 'pending' });
  }
  return { ...out, ...tail() };
}

function nextOf(out) {
  if (out.open?.length) return 'serve each open message: act <act> --for <its id>, or answer it: ack <its id> "<reply>" --close done|failed';
  if (out.items?.length || out.wakes?.length) return 'act on what waits, as this Soul; end the turn with a plan, a scheduled wake or a rest';
  return 'nothing waits: carry on the plan, or rest';
}

/** `direct`'s words: `<Soul|all> ["<words>" | --done <n> | --clear]`. */
export function directArgs(words) {
  const usage = 'usage: direct <Soul|all> "<words>" | direct <Soul> | direct <Soul> --done <n> | direct <Soul> --clear';
  const [who, ...rest] = words;
  if (!who || who.startsWith('--')) return { refused: usage };
  if (rest.length === 0) return { who, list: true };
  if (rest[0] === '--clear' && rest.length === 1) return { who, clear: true };
  if (rest[0] === '--done' && rest.length === 2 && /^\d+$/.test(rest[1])) return { who, done: Number(rest[1]) };
  if (rest.some((w) => w.startsWith('--'))) return { refused: usage };
  const text = rest.join(' ').replace(/\s+/g, ' ').trim();
  return text ? { who, words: text } : { refused: usage };
}

/**
 * `direct`: `souls` is the Souls it names (`all`: every Soul of the home), each `{id, name, dir}`. A new wish is
 * checked for every Soul before any is written, so a refusal changes nothing.
 */
export function direct(a, souls, now = Date.now()) {
  const one = (s, w) => ({ soul: s.id, ...(s.name ? { name: s.name } : {}), wishes: shownWishes(w.wishes) });
  if (a.words !== undefined) {
    const size = Buffer.byteLength(a.words);
    if (size > WISH_BYTES) throw new Refused('wish-too-long', `a wish is at most ${WISH_BYTES} bytes; this one is ${size}`);
    const kept = souls.map((s) => ({ s, w: readWishes(s.dir) }));
    const full = kept.find(({ w }) => w.wishes.length >= WISHES_MOST);
    if (full) {
      throw new Refused('wishes-full', `${full.s.name ?? full.s.id} keeps ${WISHES_MOST} wishes already: end one first (direct ${full.s.name ?? full.s.id} --done <n>: ` +
        `${full.w.wishes.map((x) => `${x.n} "${clip(x.words, 40)}"`).join(', ')}), or all of them (--clear)`);
    }
    const at = new Date(now).toISOString();
    return { ok: true, kept: kept.map(({ s, w }) => one(s, writeWishes(s.dir, { n: w.n + 1, wishes: [...w.wishes, { n: w.n + 1, words: a.words, at }] }))),
      note: 'shown at the top of each of its turns until ended: a wish starts no turn by itself', file: WISHES_FILE };
  }
  const kept = souls.map((s) => ({ s, w: readWishes(s.dir) }));
  if (a.list) return { ok: true, souls: kept.map(({ s, w }) => one(s, w)) };
  const lacks = a.done !== undefined && kept.find(({ w }) => !w.wishes.some((x) => x.n === a.done));
  if (lacks) throw new Refused('no-such-wish', `${lacks.s.name ?? lacks.s.id} has no wish ${a.done}: direct ${lacks.s.name ?? lacks.s.id} lists them`);
  return { ok: true, souls: kept.map(({ s, w }) => {
    const ended = a.clear ? w.wishes : w.wishes.filter((x) => x.n === a.done);
    return { ...one(s, writeWishes(s.dir, { n: w.n, wishes: w.wishes.filter((x) => !ended.includes(x)) })), ended: shownWishes(ended) };
  }) };
}
