// `god try`: a creator has acts tried without a Soul (soulsimulation/soulsimulation#11555). The world does each in turn, by a
// stand-in in a throwaway copy of the thing and what stands around it, and answers what came of it: nothing of the world
// itself changes. Here the words are read, and the world's answer is told.

import { noMore, takeOpt, usage } from './flags.mjs';

export const TRY_MOST = 24, AGAIN_MOST = 24;
const HOW = 'try <act>:<thing> [name=value ...] [--then <act>:<thing> ...] [--again <times>], for example: try ring:<id> --then lift:<id>';
const LINES_MOST = 24;

/** The words after `try` as the daemon's request: a list of words for each act, and how many times all are done. */
export function tryOf(words) {
  const args = [...words], again = takeOpt(args, '--again');
  if (again !== undefined && !(/^\d{1,2}$/.test(again) && again >= 1 && again <= AGAIN_MOST)) throw usage(`--again is 1 to ${AGAIN_MOST}. ${HOW}`);
  const acts = [[]];
  for (const w of args) if (w === '--then') acts.push([]); else acts.at(-1).push(w);
  noMore(args.filter((w) => w !== '--then'), Infinity, HOW);
  if (acts.some((a) => !a.length)) throw usage(HOW);
  const times = Number(again ?? 1);
  if (acts.length * times > TRY_MOST) throw usage(`${acts.length} acts ${times} times are ${acts.length * times}, and one try is at most ${TRY_MOST}`);
  return { op: 'try', acts, again: times };
}

const seconds = (ms) => Math.round(ms / 100) / 10;
const shown = (v) => (v === null || v === undefined ? 'unset' : v === true ? 'yes' : v === false ? 'no' : String(v));

/** One change of the copy as a line, null for one that says nothing to a maker. `nameOf(id, kind)`: what a thing is called. */
function line(c, nameOf, from) {
  const it = c.id === undefined ? '' : nameOf(c.id, c.kind), at = `${seconds(Math.max(0, c.at_ms - from))} s: `;
  if (c.did === 'set') return `${at}${it} ${c.field}: ${shown(c.from)} -> ${shown(c.to)}`;
  if (c.did === 'made') return `${at}${it} is made`;
  if (c.did === 'gone') return `${at}${it} is gone`;
  if (c.did === 'moved') return `${at}${it} goes to ${nameOf(c.in)}${c.slot === undefined ? '' : `, place ${c.slot}`}`;
  if (c.did === 'linked' || c.did === 'unlinked') return `${at}${c.link.replace(/^souls:/, '')} ${c.did === 'linked' ? 'begins' : 'ends'}: ${c.ends.map((e) => nameOf(e)).join(' and ')}`;
  if (c.did === 'event') return `${at}${it} tells ${c.event}`;
  return null;
}

/**
 * The world's answer `raw` (`wireTried`) as it is told. `acts`: the acts asked, in words; `read(answer)`: one answer frame as
 * `{ answer, reason, detail }`; `nameOf(id, kind)`: a thing's name in the copy this client holds.
 */
export function toldTry(raw, { acts, read, nameOf }) {
  const called = (id, kind) => (id === raw.stand_in ? 'the stand-in' : nameOf(id, kind)), ends = {};
  const lines = (row) => {
    for (const c of row.changes ?? []) if (c.did === 'set') (ends[called(c.id, c.kind)] ??= {})[c.field] = c.to;
    const said = (row.changes ?? []).map((c) => line(c, called, row.from_ms)).filter(Boolean), more = said.length - LINES_MOST + (row.more ?? 0);
    return { ...(said.length ? { happened: said.slice(0, LINES_MOST) } : {}), ...(more > 0 ? { more } : {}) };
  };
  const done = raw.rows.filter((r) => r.act !== undefined).map((r) => {
    const a = r.answer === undefined ? null : read(r.answer), ok = a?.answer === 1 || (a?.answer === 4 && !['stopped', 'blocked', 'lost'].includes(a.reason));
    return { act: acts[r.act], ...(a === null ? { came: 'to no end in the time of a try' } : ok ? { done: true } : { done: false, code: a.reason, ...(a.detail ? { why: a.detail } : {}) }), took_s: seconds(r.to_ms - r.from_ms), ...lines(r) };
  });
  const last = raw.rows.find((r) => r.act === undefined), after = last ? lines(last) : {};
  return {
    tried: done,
    ...(after.happened ? { then_by_itself: after.happened, ...(after.more ? { then_more: after.more } : {}) } : {}),
    ...(Object.keys(ends).length ? { ends } : {}),
    watched_s: seconds(raw.ran_ms),
    ...(raw.cut_short ? { cut_short: 'the time of a try was up before all was seen' } : {}),
    ...(raw.left_out ? { left_out: raw.left_out } : {}),
    say: 'tried by a stand-in in a copy: nothing in the world has changed. The copy holds the thing and what stands within 15 m of it, no other Soul, and no timer that was already running',
  };
}
