// The dashboard's first screen (soulsimulation/soulsimulation#11828): one card for each Soul, by five things a person asks:
// where it is, what it is doing, its last words, what comes next, and its turns today, with what those cost while the owner was
// away (soulsimulation/soulsimulation#11829). Composed from what the page has read already (`cast`, the basics, its day), the
// log of Away, and its schedule and plan on this machine: nothing is asked of a world and nothing is sent. Facts only: the words
// round them are the page's (./cards-app.mjs).
import { readFileSync } from 'node:fs';
import { cleanName } from '../soul/clean.mjs';
import { join } from 'node:path';
import { doWords, listed, readSchedule } from '../schedule/schedule.mjs';
import { planFile, readPlan, stateOf } from '../schedule/plan.mjs';
import { readTurns } from '../wake/turns.mjs';
import { dayOf, spentOf } from '../away/spent.mjs';
import { readLog } from '../away/log.mjs';
import { isOpen } from '../soul/promises.mjs';
import { runtimeOf } from './home.mjs';

/** The days of cost behind "more". */
export const DAYS_SHOWN = 7;
/** A thing's id as the world writes it after a name: never for a person to read. */
const ID = /\s*\((?:[a-z]_)?[0-9a-f]{8,}-\d+\)/g, BARE = /^[0-9a-f]{8,}-\d+$/;
const plain = (v) => (typeof v === 'string' ? v.replace(ID, '').trim() || null : null);
/** An act as a person reads it: `walk:0123...-4` is "walk", `walk:living room` "walk: living room". */
const act = (a) => { const [verb, ...rest] = String(a).split(':').filter((w) => !BARE.test(w)); return [verb.replace(/[-_]/g, ' '), ...rest].join(': '); };
/** A step of a plan, in plain words. */
const step = (t) => (t.startsWith('act ') ? act(t.slice(4).split(' ')[0]) : t.startsWith('wake ') ? `ask its agent: ${t.slice(5)}` : t.replace(ID, ''));
/** What became of an entry that came once and is not to come again. */
const OVER = new Set(['cancelled', 'missed', 'done', 'ended', 'refused', 'rung', 'expired', 'failed', 'stopped', 'sent', 'started']);

/**
 * What comes next for a Soul, the first of: the plan it is on; what is set for a time on this computer's clock; what is set for a
 * time in its world, or for when something happens; a promise it has not kept; its goal's next step. Null: nothing.
 * `{kind: 'plan'|'set'|'promise'|'goal', text, at?, when?, more?}`, `more` how many others of that sort there are.
 */
export function nextOf({ entries = [], plan = null, promises = [], goals = [] }, now) {
  const more = (n) => (n > 0 ? { more: n } : {});
  const rows = entries.filter((e) => (e.every || !OVER.has(e.status)) && !(Date.parse(e.until) < now)).flatMap((e) => {
    const at = e.next ?? (Date.parse(e.at) > now ? e.at : null);
    const when = e.every && !e.next ? `every ${e.every} in its world` : e.world ? `at ${e.world} in its world` : e.when ? 'when something it waits for happens' : e.item ? 'at an event of its world' : null;
    const text = e.wake ?? (e.name ? `its routine ${e.name}` : e.acts ? act(e.acts[0]) : plain(doWords(e)));
    return at || when ? [{ kind: 'set', text, ...(at ? { at } : { when }) }] : [];
  }).sort((a, b) => (a.at ? Date.parse(a.at) : 8.64e15) - (b.at ? Date.parse(b.at) : 8.64e15));
  if (plan?.on && ['running', 'paused'].includes(plan.status)) return { kind: 'plan', text: step(plan.on), step: plan.step, of: plan.of, ...(plan.status === 'paused' ? { paused: true } : {}), ...more(rows.length) };
  if (rows.length) return { ...rows[0], ...more(rows.length - 1) };
  const owed = promises.filter((p) => p.by === 'me' && isOpen(p));
  if (owed.length) return { kind: 'promise', text: owed[0].what, to: owed[0].person, ...more(owed.length - 1) };
  const goal = goals.findLast((g) => g.next);
  return goal ? { kind: 'goal', text: goal.next } : null;
}

/** What became of each entry of a Soul's schedule, as its client saved it. */
const marksOf = (home, soul) => { try { return JSON.parse(readFileSync(runtimeOf(home, soul).state, 'utf8')).schedule?.marks ?? {}; } catch { return {}; } };

/** Each world's own name, as this home kept it when it paired: `{eden: 'Eden'}`. */
const worldNames = (home) => { try { return Object.fromEntries(Object.entries(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).worlds ?? {}).flatMap(([k, w]) => (typeof w?.name === 'string' && cleanName(w.name, 60) ? [[k, cleanName(w.name, 60)]] : []))); } catch { return {}; } };

/** How a Soul's client stands: `retired`, `down` (not running), `slow` (no answer in time), `offline` (running, no world), `here`. */
const standing = (s, c) => (s.state === 'retired' ? 'retired' : c?.client === 'not answering' ? 'slow' : c?.client !== 'running' ? 'down' : s.daemon?.connected === false ? 'offline' : 'here');

/** One card for each of `souls` (the home's list with their state), from `cast` (castView's answer), `basics` (soulBasics) and
 *  `days` (soulDays). A retired Soul comes last. */
export function cardsOf(home, { souls, cast, basics, days }, now = Date.now()) {
  const turns = readTurns(home).filter((t) => t.at <= now && dayOf(t.at) === dayOf(now));
  let spent; try { spent = spentOf(readLog(home)); } catch { spent = null; } // a log that cannot be read is said by the page's own line
  const names = worldNames(home), called = (w) => (w ? names[w] ?? w : null);
  const cards = souls.map((s) => {
    const c = cast.souls.find((x) => x.id === s.id), b = basics.find((x) => x.soul === s.id), d = days.find((x) => x.soul === s.id);
    const live = b?.now?.live === true, mine = turns.filter((t) => t.souls?.includes(s.id)), cost = spent?.souls.get(s.id) ?? [];
    const place = [b?.now?.placeName && { name: b.now.placeName, metres: b.now.metres || 0 }, plain(c?.place) && { name: plain(c.place), metres: 0 }, b?.where?.placeName && { name: b.where.placeName, metres: 0 }].find(Boolean);
    const { entries } = listed(readSchedule(join(home, 'souls', s.id, 'memory', 'schedule.md')), marksOf(home, s.id), now);
    return {
      soul: s.id, name: s.name ?? s.id, world: called(c?.world ?? s.world), state: standing(s, c),
      where: place ?? null, seenAt: live ? null : b?.now?.seenAt ?? c?.lastKnownAt ?? b?.where?.seenAt ?? null,
      doing: { status: plain(b?.doing?.status), body: plain(c?.doing), inWorld: b?.doing?.inWorld ?? null },
      said: d?.said ?? null,
      next: nextOf({ entries, plan: stateOf(readPlan(planFile(home, s.id))), promises: d?.promises, goals: d?.goals }, now),
      turns: { today: mine.length, away: mine.filter((t) => t.mode === 'away').length },
      spent: { today: cost.find((x) => x.day === dayOf(now)) ?? null, days: cost.slice(0, DAYS_SHOWN) },
      waiting: c ? c.waiting.items + c.waiting.wakes : 0, listened: c?.listener.attached === true, declined: c?.listener.answer === 'no',
    };
  });
  return cards.sort((a, b) => Number(a.state === 'retired') - Number(b.state === 'retired'));
}
