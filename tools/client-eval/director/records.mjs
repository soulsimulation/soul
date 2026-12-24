// What a long run counts, from records others keep (`long.mjs`): the world's public event index (what each body did, by
// the world's own clock), the directory's mailbox (which owner's message is closed, and how), each Soul's memory log and
// the home's turn list. The runner's own log says only what was sent and when.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { scan } from '../../../src/history/history.mjs';

/** Rows of the index that are not something a Soul began: an end, a time limit. */
const NOT_BEGUN = /move-ended|act-deadline|order-ended|activity-ended|left$/;
const plain = (kind) => String(kind).replace(/@.*$/, '').replace(/^souls:/, '');

/** The world's rows of [from, to] (ms) that Souls began: `[{ at, soul, kind }]`, oldest first. `base`: its history. */
export async function begun(base, from, to) {
  const get = async (key) => { const r = await fetch(base + key, { signal: AbortSignal.timeout(30_000) }); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; };
  const { found } = await scan(get, from * 1000, to * 1000, (_node, actor) => actor[0] === 1);
  return found.map((f) => ({ at: Math.round(f.at / 1000), soul: `s_${f.actor}`, kind: plain(f.kind) })).filter((f) => !NOT_BEGUN.test(f.kind));
}

/** Whole lines of a JSON-lines file, those that read. */
export function jsonl(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });
}

/** What one Soul's own memory says it finished: `[{ at, act, phase }]`. */
export const remembered = (home, soul) => jsonl(join(home, 'souls', soul, 'memory/log/memory-events.jsonl'))
  .filter((r) => r.kind === 'event' && r.value?.type === 'outcome').map((r) => ({ at: Date.parse(r.value.at), act: r.value.act, phase: r.value.phase }));

/** The windows of [from, to] of `ms` each, without those that touch the night. */
export function windows(from, to, ms, night = null) {
  const out = [];
  for (let a = from; a + ms <= to; a += ms) if (!night || a + ms <= night.from || a >= night.to) out.push({ from: a, to: a + ms });
  return out;
}

/** The windows no part of which lies in a gap (`{ from, to }`): in one the machine slept, and nobody could begin anything. */
export const whole = (wins, gaps) => wins.filter((w) => !gaps.some((g) => g.from < w.to && g.to > w.from));

/** What a stretch without a tick was, by the machine's own word: its last wake falls in it, or it only stood. */
export const gapOf = (from, to, wokeAt) => ({ what: 'gap', at: to, from, to, asleep: wokeAt === null ? null : wokeAt >= from - 1000 && wokeAt <= to + 1000 });

/** How a run ended. One without an `end` whose runner is gone broke off, when it wrote last; `bootAt`: when the machine started. */
export function endOf(rows, samples, { runnerUp, bootAt, planned, now }) {
  const said = rows.find((r) => r.what === 'end');
  if (said) return { at: said.at, why: said.why, whole: said.why === ALL_HOURS };
  if (runnerUp) return { at: Math.min(now, planned), why: 'not yet', whole: false };
  const at = Math.max(0, ...rows.map((r) => r.at ?? 0), ...samples.map((s) => s.at));
  return { at, why: bootAt !== null && bootAt > at ? `BROKE OFF: the machine was started again at ${new Date(bootAt).toISOString().slice(0, 16)}Z` : 'BROKE OFF: its runner is gone and wrote no end', whole: false };
}
export const ALL_HOURS = 'the hours are over';

/** Each Soul's waking windows with nothing begun: `[{ soul, from }]`. */
export function stillWindows(rows, souls, wins) {
  const out = [];
  for (const soul of souls) {
    const at = rows.filter((r) => r.soul === soul).map((r) => r.at);
    for (const w of wins) if (!at.some((t) => t >= w.from && t < w.to)) out.push({ soul, from: w.from });
  }
  return out;
}

/**
 * Why a Soul with the plan `plan` (its `plan.json`) begins nothing at `now`: `{ kind, cause }`, or null when it has no open
 * plan. `turn`: the plan handed itself back and waits for a turn; `own-wait`: a wait the plan itself names; `act`: its act
 * has no end yet; `client`: its process is gone; `overdue`: none of these. `from`: since when that is so (ms), where the plan says it. `left`: the turns the home may still spend this hour.
 */
export function whyStill(plan, { now, up = true, left = null, clock = (ms) => `${new Date(ms).toISOString().slice(11, 16)}Z` }) {
  if (!plan || !['running', 'paused'].includes(plan.status)) return null;
  const step = `step ${(plan.current?.n ?? plan.step ?? 0) + 1} of ${plan.steps?.length ?? '?'}`;
  if (!up) return { kind: 'client', cause: 'its client is not running' };
  if (plan.status === 'paused') return { kind: 'turn', from: plan.paused?.at, cause: `its plan stopped at ${step} (${[plan.paused?.what, plan.paused?.reason].filter(Boolean).join(', ')})${plan.paused?.at ? ` at ${clock(plan.paused.at)}` : ''} and waits for a turn${left === null ? '' : `; the home has ${left} left this hour`}` };
  if (plan.current?.until > now - 60_000) return { kind: 'own-wait', cause: `its plan waits by itself until ${clock(plan.current.until)} (${step})` };
  if (plan.current?.sequence !== undefined) return { kind: 'act', from: plan.current.sentAt ?? plan.current.startedAt, cause: `its act of ${step}, sent at ${clock(plan.current.sentAt ?? plan.current.startedAt)}, has no end yet` };
  return { kind: 'overdue', from: plan.current?.until, cause: `${step} is due and was not begun` };
}

/**
 * The owner's messages: each with how often it was handed, answered (an act sent for it that the world took, or an `ack`
 * the client took) and what the directory says of it. `lost`: still open, or closed by the directory's own time limit,
 * `graceMs` after it was sent; or closed as failed with no answer ever taken, as one let go after its 15 minutes with no
 * chat to read it. `twice`: two answers of the same kind, or an act that closed it done and an `ack` too.
 */
export function ledger(mails, rows, states, now, graceMs = 10 * 60_000) {
  const handed = rows.filter((r) => r.what === 'handed').flatMap((r) => r.items).filter((i) => i.kind === 'mail');
  const served = rows.filter((r) => r.what === 'turn').flatMap((r) => r.served.map((s) => ({ ...s, turn: r.at })));
  return mails.map((m) => {
    const mine = served.filter((s) => s.id === m.id), state = states[m.id] ?? null;
    const acts = mine.filter((s) => s.how === 'act' && s.ok).length, acks = mine.filter((s) => s.how === 'ack' && s.ok).length;
    const first = mine.find((s) => s.ok);
    return { ...m, state, handed: handed.filter((h) => h.id === m.id).length, again: handed.filter((h) => h.id === m.id && h.again).length, acts, acks,
      answeredAfterMs: first ? first.at - m.at : null,
      lost: state === null || state === 'open' ? now - m.at > graceMs : state !== 'done' && !first, twice: acts > 1 || acks > 1 };
  });
}

/**
 * For each act an owner asked for that still went when its turn ended: when it ended, by the Soul's own memory
 * (`outcomes(id)`), and how long until the Soul's next turn (`told`), or until `end` when none came:
 * `[{ name, at, s, told }]`. A Soul whose plan the message paused stands for that long.
 */
export function toldOf(turns, outcomes, end) {
  return turns.flatMap((t) => (t.served.some((s) => s.how === 'act' && s.ok && s.phase === 'running') ? [t] : [])).flatMap((t) => {
    const at = outcomes(t.id).filter((o) => o.at >= t.at).map((o) => o.at).sort((a, b) => a - b)[0];
    const next = turns.filter((u) => u.id === t.id && u.at > t.at).map((u) => u.at).sort((a, b) => a - b)[0];
    return at === undefined || (next !== undefined && next <= at) ? [] : [{ name: t.name, at, s: Math.round(((next ?? end) - at) / 1000), told: next !== undefined }];
  });
}

/** Milliseconds from an owner's words to the first thing each Soul began for them, by the world's index. */
export function toAct(rows, soul, saidAt, turnAt, withinMs = 10 * 60_000) {
  const r = rows.find((x) => x.soul === soul && x.at >= (turnAt ?? saidAt) - 1000 && x.at <= saidAt + withinMs);
  return r ? Math.max(0, r.at - saidAt) : null;
}

export const middle = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
export const most = (xs) => { const s = xs.filter((x) => x != null); return s.length ? Math.max(...s) : null; };
