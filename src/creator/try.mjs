// `god try`: a creator has acts tried without a Soul (soulsimulation/soulsimulation#11555). The world does each in turn, by a
// stand-in in a throwaway copy of the thing and what stands around it, and answers what came of it: nothing of the world
// itself changes. Here the words are read, and the world's answer is told.

import { cleanName } from '../soul/clean.mjs';
import { achievedOf } from '../stats/trace.mjs';
import { noMore, takeOpt, usage } from './flags.mjs';

export const TRY_MOST = 24, AGAIN_MOST = 24;
const HOW = 'try <act>:<thing> [name=value ...] [--then <act>:<thing> ...] [--again <times>], for example: try ring:<id> --then lift:<id>';
const LINES_MOST = 24, TEXT_MOST = 200;
const WORD = /^[\w:.-]{1,80}$/;
/** What the world writes down for its own keeping: the change it stands beside is told, so it says nothing more. */
const KEEPING = /^souls:(effect|reserves|form-started|form-ended|act-deadline|act-ended)$/;

/** A copied value as its field `f` (a kind's entry) means it: the world keeps a yes-or-no as 1 or 0, and a word of a list with its
 *  kind's prefix. One never set is the entry's own default; a value the copy does not spell stays null. */
export function meant(f, v) {
  const known = f?.type === 'bool' || f?.type === 'enum' || f?.type === 'int', it = v === null || v === undefined ? (known ? f.default ?? null : null) : v;
  if (f?.type === 'bool') return it === 1 ? true : it === 0 ? false : it;
  return f?.type === 'enum' && typeof it === 'string' ? it.replace(/^[^:]*:/, '') : it;
}

/** The words after `try` as the daemon's request: a list of words for each act, and how many times all are done. */
export function tryOf(words) {
  const args = [...words], again = takeOpt(args, '--again');
  if (again !== undefined && !(/^\d{1,2}$/.test(again) && again >= 1 && again <= AGAIN_MOST)) throw usage(`--again is 1 to ${AGAIN_MOST}. ${HOW}`);
  const acts = [[]];
  for (const w of args) if (w === '--then') acts.push([]); else acts.at(-1).push(w);
  noMore(args.filter((w) => w !== '--then'), Infinity, HOW);
  if (acts.some((a) => !a.length)) throw usage(HOW);
  const stray = acts.flatMap((a) => a.slice(1)).find((w) => !/^[A-Za-z0-9_]+=/.test(w));
  if (stray !== undefined) throw usage(`${cleanName(stray)}: put --then before the next act, and quotes around a name of several words. ${HOW}`);
  const times = Number(again ?? 1);
  if (acts.length * times > TRY_MOST) throw usage(`${acts.length} acts ${times} times are ${acts.length * times}, and one try is at most ${TRY_MOST}`);
  return { op: 'try', acts, again: times };
}

const seconds = (ms) => Math.round(ms / 100) / 10;
/** A value in a line, or the name a kind gave its field, event or link. A text may be anybody's words, so it is quoted and on one line. */
const shown = (v) => (v === true ? 'yes' : v === false ? 'no' : typeof v === 'string' && !WORD.test(v) ? JSON.stringify(cleanName(v, TEXT_MOST)) : String(v));
/** What a field was and is. The copy tells null for a value it does not spell (a list, a long text), and for a field that was not set. */
const changed = (from, to) => (to === null || to === undefined ? 'changed' : from === null || from === undefined ? `now ${shown(to)}` : `${shown(from)} -> ${shown(to)}`);

/** One change of the copy as a line, null for one that says nothing to a maker. `nameOf(id, kind)`: what a thing is called. */
function line(c, nameOf, from) {
  const it = c.id === undefined ? '' : nameOf(c.id, c.kind), at = `${seconds(Math.max(0, c.at_ms - from))} s: `;
  if (c.did === 'set') return `${at}${it} ${shown(c.field)}: ${changed(c.from, c.to)}`;
  if (c.did === 'made') return `${at}${it} is made`;
  if (c.did === 'gone') return `${at}${it} is gone`;
  if (c.did === 'moved') return `${at}${it} goes to ${nameOf(c.in)}${c.slot === undefined ? '' : `, place ${c.slot}`}`;
  if (KEEPING.test(c.event ?? c.link ?? '')) return null;
  if (c.did === 'linked' || c.did === 'unlinked') return `${at}${shown(c.link.replace(/^souls:/, ''))} ${c.did === 'linked' ? 'begins' : 'ends'}: ${c.ends.map((e) => nameOf(e)).join(' and ')}`;
  if (c.did === 'event') return `${at}${it} tells ${shown(c.event)}`;
  return null;
}

/** How long the copy was looked at after the last act, and why no longer: a quiet answer is never said of a time nobody looked at.
 *  A world before it gives no reason (`stopped`); what is known then is how long it was. */
function lookedOn(last, stopped, short) {
  const s = seconds(last.to_ms - last.from_ms), part = `${s} s of the ten minutes after the last act`;
  if (stopped === 'not') return 'not at all after the last act: an act came to no end';
  if (stopped === 'still') return `${part}: then nothing was under way, nothing due in the rest of them, and nothing had changed for a minute`;
  if (stopped === 'whole' || s >= 600) return 'the whole ten minutes after the last act';
  return `${part}: the time of a try was up${short ? '' : ', with no timer of a thing due in the rest'}`;
}

/**
 * The world's answer `raw` (`wireTried`) as it is told. `acts`: the acts asked, in words; `read(answer)`: one answer frame as
 * `{ answer, reason, detail }`; `nameOf(id, kind)`: a thing's name in the copy this client holds; `fieldOf(kind, field)`: what
 * the kind's entry says of a field, null when this client holds no such entry.
 */
export function toldTry(raw, { acts, read, nameOf, fieldOf = () => null }) {
  // Two things of one name are told apart by their ids: the maker of three bells asks which of them rang.
  const rows = raw.rows.map((r) => ({ ...r, changes: (r.changes ?? []).map((c) => { const f = c.did === 'set' ? fieldOf(c.kind, c.field) : null; return f ? { ...c, from: meant(f, c.from), to: c.to === null ? null : meant(f, c.to) } : c; }) }));
  const things = new Map(), ends = new Map(), name = (id, kind) => (id === raw.stand_in ? 'the stand-in' : nameOf(id, kind));
  for (const c of rows.flatMap((r) => r.changes)) for (const [id, kind] of [[c.id, c.kind], [c.in], ...(c.ends ?? []).map((e) => [e])]) if (id !== undefined && (kind || !things.has(id))) things.set(id, name(id, kind));
  const names = [...things.values()];
  const called = (id, kind) => { const n = things.get(id) ?? name(id, kind); return names.indexOf(n) === names.lastIndexOf(n) || n.includes(id) ? n : `${n} (${id})`; };
  const lines = (row) => {
    for (const c of row.changes) if (c.did === 'set') {
      if (!ends.has(c.id)) ends.set(c.id, new Map());
      if (c.to === null) ends.get(c.id).delete(c.field); else ends.get(c.id).set(c.field, typeof c.to === 'string' ? cleanName(c.to, TEXT_MOST) : c.to);
    }
    const said = row.changes.map((c) => line(c, called, row.from_ms)).filter(Boolean), more = said.length - LINES_MOST + (row.more ?? 0);
    return { ...(said.length ? { happened: said.slice(0, LINES_MOST) } : {}), ...(more > 0 ? { more } : {}) };
  };
  const done = rows.filter((r) => r.act !== undefined).map((r) => {
    const a = r.answer === undefined ? null : read(r.answer), ok = achievedOf(a?.answer, a?.reason);
    return { act: acts[r.act], ...(a === null ? { came: 'to no end in the time of a try' } : ok ? { done: true } : { done: false, code: a.reason, ...(a.detail ? { why: a.detail } : {}) }), took_s: seconds(r.to_ms - r.from_ms), ...lines(r) };
  });
  const last = rows.find((r) => r.act === undefined), after = last ? lines(last) : {}, ended = [...ends].filter(([, f]) => f.size);
  return {
    tried: done,
    ...(after.happened ? { then_by_itself: after.happened, ...(after.more ? { then_more: after.more } : {}) } : {}),
    ...(ended.length ? { ends: Object.fromEntries(ended.map(([id, f]) => [called(id), Object.fromEntries(f)])) } : {}),
    watched_s: seconds(raw.ran_ms),
    ...(last ? { looked_on: lookedOn(last, raw.stopped, raw.cut_short) } : {}),
    ...(raw.cut_short ? { cut_short: 'the time of a try was up before all was seen' } : {}),
    ...(raw.left_out ? { left_out: raw.left_out } : {}),
    say: 'tried by a stand-in in a copy: nothing in the world has changed. The copy holds the thing and what stands within 15 m of it, no other Soul, and no timer that was already running',
  };
}
