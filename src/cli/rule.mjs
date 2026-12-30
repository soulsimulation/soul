// souls#7215: `rule`, the one verb for what happens later: a trigger and what to do. It is a front for the stores that
// already run them, and changes none of how they run: every act is sent by the Soul's client on the owner's machine
// when it is due; no order waits in the world (Gene, 8 Dec).
//
//   rule                                              every rule, with what it does and what it costs
//   rule add "<when>" act <act> [<act>...]            acts, sent by the client when due: no turn
//   rule add "<when>" '<step>' ['<step>'...] [--name <name>] [--tell-end]
//                                                     a plan's steps (`help time`), run by the client: no turn
//   rule add "<when>" wake "<why>" [--every <n>m]     a turn of the budget, with the why
//   rule add "offer from <soul id>..." accept <kind> [--hours <n>] [--max <n>] --yes
//                                                     accept that kind of offer by itself (a reflex), on the owner's yes
//   rule add "<event>" act <act> [--every <n>h] [--within <n>m] --yes
//                                                     a habit: one gesture or walk each time that happens, at most once
//                                                     an hour for the same Soul, sent by the client on the owner's yes
//   rule try "<event>" wake "<why>"                   what an event's wake would have cost over the last day; adds nothing
//   rule remove <id | name>                           in an away turn, only one the Soul made (#8730, #8783)
//   rule day | rule day "<sentence>"|<ready day> [--yes] | rule day off
//                                                     a whole day from one sentence (../schedule/day.mjs), on the owner's yes
//
// `<when>` is a time (`2026-12-09T08:00:00Z`, `world 20:00`, `every mon 09:00`, `every day 07:30`, `every 30m`), a
// calendar item (`item <calendar id>`), an event (`act-ended`, `called`, `soul-arrives [<soul id>]`, `idle <minutes>`,
// or R9's pattern as JSON), or a thing's state (`{"thing":"<id>","state":"free"}`). The stores: a time's (and an
// event's acts or steps) is the Soul's `memory/schedule.md` (../schedule/schedule.mjs), ids `s<n>`; an event's wake is
// a wake rule (../wake/wake.mjs), ids `w<n>`; an accept is a reflex (../reflex/reflex.mjs), ids `r<n>`; an act on an
// event is a habit (../reflex/habit.mjs), ids `h<n>`.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REFUSED, addEntry, addingAs, listed, parseDo, readSchedule, removeEntry, shown } from '../schedule/schedule.mjs';
import { actsAsSet } from '../schedule/acts.mjs';
import { newPlan } from '../schedule/plan.mjs';
import { everyOf, everyText, ruleMaker, todayOf } from '../wake/wake.mjs';
import { habitActSaid, habitWhen, parseHabit, lengthSaid, shownHabit } from '../reflex/habit.mjs';
import { reflexRequest } from './reflex.mjs';
import { isFlagWord } from './command-flags.mjs';
import { DAY_USAGE } from '../schedule/day.mjs';

export const RULE_USAGE = 'rule | rule add "<when>" act <act>... | rule add "<when>" \'<step>\'... [--name <name>] [--tell-end] [--refused skip|stop|wake] | '
  + 'rule add "<when>" wake "<why>" [--every <n>m] | rule add "<event>" act <act> [--every <n>h] [--within <n>m] --yes | rule add "offer from <soul id>" accept <kind> [--hours <n>] [--max <n>] --yes | '
  + `rule try "<event>" wake "<why>" | rule remove <id> | ${DAY_USAGE}`;
/** What each kind of rule costs, as `rule` lists it. */
export const COSTS = {
  acts: 'no turn: your client sends them when due',
  plan: 'no turn: your client runs the steps; a refused one skips that run unless the rule says --refused wake or stop',
  wake: 'a turn of your budget each time it fires',
  accept: 'no turn: your client accepts by itself, on your owner\'s yes',
  habit: 'no turn: your client sends it by itself, on your owner\'s yes',
};
/** The commands `rule` took over, answered one more release with `moved`: the `rule` form that does what they did. */
export const MOVED = {
  schedule: 'rule add "<when>" act <act>... | rule add "<when>" wake "<why>" | rule | rule remove <id>',
  routine: 'rule add "<when>" \'<step>\'... --name <name> | rule | rule remove <name>',
  wake: 'rule add "<event>" wake "<why>" | rule try "<event>" wake "<why>" | rule remove <id>; its budget: automation budget',
  reflex: 'rule add "offer from <soul id>" accept <kind> --yes | rule remove <id>',
};

/** The named events a wake rule knows (the request's WAKES), and what each matches. */
const NAMED = {
  'act-ended': () => ({ when: { event: 'client:act-ended' } }),
  called: () => ({ when: { event: ['souls:activity-proposed', 'souls:said'] }, called: true }),
  'soul-arrives': (who) => ({ when: { event: 'souls:move-ended', ...(who ? { from: [who] } : {}) } }),
  idle: (minutes) => ({ when: { event: 'client:idle', fields: { 1: Number(minutes) * 60 } } }),
};
const SOUL = /^s_[A-Za-z0-9_-]{1,80}$/;
const refused = (code, detail) => ({ refused: code, detail });

/**
 * A `<when>` read: `{time}` (a time or a calendar item, the schedule's own words), `{event, rule}` (a wake rule's
 * `when`, or its `filter`), `{state, rule}` (a thing's state), `{offer: [soul ids]}`, or a refusal.
 */
export function whenOf(text) {
  const t = String(text ?? '').trim();
  if (!t) return refused('rule-when', 'a <when>: a time, a calendar item, an event, a thing\'s state or "offer from <soul id>"');
  const words = t.split(/\s+/);
  if (words[0] === 'offer' && words[1] === 'from') {
    const from = words.slice(2);
    if (!from.length || !from.every((s) => SOUL.test(s))) return refused('rule-when', 'offer from <soul id, s_...> [<soul id>...]');
    return { offer: from };
  }
  if (words[0] === 'act-ended' && words.length === 1) return { event: true, rule: NAMED['act-ended']() };
  if (words[0] === 'called' && words.length === 1) return { event: true, rule: NAMED.called() };
  if (words[0] === 'soul-arrives' && words.length <= 2) {
    if (words[1] !== undefined && !SOUL.test(words[1])) return refused('rule-when', 'soul-arrives [<soul id, s_...>]');
    return { event: true, rule: NAMED['soul-arrives'](words[1]) };
  }
  if (words[0] === 'idle') {
    if (words.length !== 2 || !/^\d{1,4}$/.test(words[1]) || Number(words[1]) < 1) return refused('rule-when', 'idle <whole minutes, at least 1>');
    return { event: true, rule: NAMED.idle(words[1]) };
  }
  if (t.startsWith('{')) {
    let o;
    try { o = JSON.parse(t); } catch { return refused('rule-when', 'an event or a thing\'s state is one JSON object'); }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return refused('rule-when', 'an event or a thing\'s state is one JSON object');
    if ('thing' in o) return { state: true, rule: { when: o } };
    if ('filter' in o && Object.keys(o).length === 1) return { state: true, rule: { filter: o.filter } };
    return { event: true, rule: { when: o } };
  }
  return { time: t };
}

/** Takes `--flag <value>` out of `words`; undefined when it is not there. */
const take = (words, flag) => {
  const k = words.indexOf(flag);
  if (k < 0) return undefined;
  const v = words[k + 1];
  words.splice(k, 2);
  return v ?? '';
};

/**
 * `rule` words (after the command, `--soul` and the other common flags taken out) as what to do: `{local: 'rule', ...}`
 * for the Soul's schedule, `{req}` for its client (a wake rule or a reflex), or `{refused, detail}`.
 * `opts.until` and `opts.missed` are the schedule's own flags, read before.
 */
export function ruleOf(args, { until, missed } = {}, env = process.env) {
  const words = [...args];
  const [sub = 'list', ...rest] = words;
  if (sub === 'list') return rest.length ? refused('rule-usage', RULE_USAGE) : { local: 'rule', do: 'list' };
  if (sub === 'remove') {
    if (rest.length !== 1 || !rest[0]) return refused('rule-usage', RULE_USAGE);
    const id = rest[0];
    if (/^w\d+$/.test(id)) return { req: { op: 'wake', do: 'remove', id } };
    if (/^r\d+$/.test(id)) return { req: { op: 'reflex', do: 'remove', id } };
    if (/^h\d+$/.test(id)) return { req: { op: 'habit', do: 'remove', id } };
    return { local: 'rule', do: 'remove', id };
  }
  if (sub === 'day') {
    const said = rest.filter((w) => w !== '--yes'), yes = said.length < rest.length, off = said.length === 1 && said[0] === 'off', stray = said.find(isFlagWord);
    if (stray) return refused('unknown-flag', `${stray.slice(0, 40)}: not a flag of rule day; its own: --yes`);
    if (yes && (off || !said.length)) return refused('rule-usage', DAY_USAGE);
    return { local: 'rule', do: 'day', words: off || !said.length ? null : said.join(' '), yes, off };
  }
  if (sub !== 'add' && sub !== 'try') return refused('rule-usage', RULE_USAGE);
  const flags = [...rest];
  const tellEnd = flags.includes('--tell-end');
  if (tellEnd) flags.splice(flags.indexOf('--tell-end'), 1);
  const name = take(flags, '--name'), every = take(flags, '--every'), onRefused = take(flags, '--refused');
  // souls#7216: what a refused step of the steps does: skip (the default) that run, stop, or wake
  if (onRefused !== undefined && !REFUSED.includes(onRefused)) return refused('rule-usage', `--refused ${REFUSED.join('|')}: what a refused step does (skip, the default: that run ends and the next runs)`);
  // a habit's own flags; an accept reads its --yes itself (reflex.mjs)
  const ownsYes = flags[1] !== 'accept', yes = ownsYes && flags.includes('--yes'), within = ownsYes ? take(flags, '--within') : undefined;
  if (yes) flags.splice(flags.indexOf('--yes'), 1);
  const [whenText, verb, ...does] = flags;
  if (whenText === undefined || verb === undefined) return refused('rule-usage', RULE_USAGE);
  const stray = verb !== 'accept' && [verb, ...does].find(isFlagWord);
  if (stray) return refused('unknown-flag', `${stray.slice(0, 40)}: not a flag of rule; its own: --name, --tell-end, --refused, --every, --until, --missed, and for accept --hours, --max, --yes`);
  const when = whenOf(whenText);
  if (when.refused) return when;
  // soulsimulation/soulsimulation#10029: these two are the schedule's; a wake on an event and an accept were kept without them
  const timed = until !== undefined ? '--until' : '--missed', untimed = until === undefined && missed === undefined;
  const timeOnly = (what) => refused('rule-when-do', `${what} takes a time or a calendar item as its <when>`);
  // An accept: a reflex, kept by the Soul's client; reflex.mjs asks for the owner's yes.
  if (verb === 'accept') {
    if (!when.offer) return refused('rule-when-do', 'accept <kind> takes "offer from <soul id>..." as its <when>');
    if (sub === 'try') return refused('rule-usage', 'rule try is for a wake on an event');
    if (!untimed) return refused('unknown-flag', `${timed}: not a flag of accept; its own: --hours, --max, --yes`);
    const [kind, ...more] = does;
    if (!kind || kind.startsWith('--') || name !== undefined || every !== undefined || tellEnd || onRefused !== undefined) return refused('rule-usage', 'rule add "offer from <soul id>..." accept <kind> [--hours <n>] [--max <n>] --yes');
    try { return { req: reflexRequest(['add', 'accept', kind, ...when.offer, ...more], env) }; } catch (e) { return { refused: e.code ?? 'rule-usage', detail: e.message, ...(e.ask ? { ask: e.ask } : {}) }; }
  }
  if (when.offer) return refused('rule-when-do', '"offer from <soul id>" is the <when> of accept <kind>');
  // One act on an event is a habit: kept and sent by the Soul's client. Words heard, with none of a habit's flags, stay
  // the schedule's: once.
  const heardOnce = when.rule?.when?.event === 'souls:said' && every === undefined && within === undefined && !yes;
  if (sub === 'add' && verb === 'act' && when.event && !when.rule.called && !heardOnce) {
    if (name !== undefined || tellEnd || onRefused !== undefined) return refused('rule-usage', '--name, --tell-end and --refused are for steps');
    if (!untimed) return refused('unknown-flag', `${timed}: not a flag of an act on an event; its own: --every, --within, --yes. It stays until rule remove <id>`);
    return habitRequest({ when: when.rule.when, does, every, within, yes }, env);
  }
  if (yes || within !== undefined) return refused('unknown-flag', `${yes ? '--yes' : '--within'}: a flag of an act on an event (rule add "soul-arrives" act wave:them --yes)`);
  // A wake: on an event or a thing's state, a wake rule with its budget and cooldown; at a time, a schedule entry.
  if (verb === 'wake') {
    const why = does.join(' ').trim();
    if (!why) return refused('rule-usage', 'wake "<why>": one line your next turn reads');
    if (name !== undefined || tellEnd || onRefused !== undefined) return refused('rule-usage', '--name, --tell-end and --refused are for steps');
    if (when.time !== undefined) {
      if (sub === 'try') return refused('rule-usage', 'rule try is for an event: a time fires when it says');
      if (every !== undefined) return refused('rule-usage', '--every is an event\'s cooldown; a time says its own repeat (every <n>m)');
      return { local: 'rule', do: 'add', when: when.time, does: `wake ${why}`, until, missed };
    }
    if (!untimed) return refused('unknown-flag', `${timed}: not a flag of a wake on an event; its own: --every. It stays until rule remove <id>`);
    const rule = { ...when.rule, why, ...(every !== undefined ? { every } : {}) };
    return { req: { op: 'wake', do: sub, rule } };
  }
  if (sub === 'try') return refused('rule-usage', 'rule try "<event>" wake "<why>": what its wakes would have cost; acts and steps cost no turn');
  if (every !== undefined) return refused('rule-usage', '--every is a wake\'s cooldown');
  if (when.state) return refused('rule-when-do', 'a thing\'s state wakes you (wake "<why>"); a step waits for one: \'wait until <filter>\'');
  if (when.rule?.called) return refused('rule-when-do', 'called wakes you (wake "<why>")');
  // Of the events, only words heard reach the schedule's entries; any other event wakes you, and acts follow in your turn.
  if (when.time === undefined && when.rule?.when?.event !== 'souls:said') return refused('rule-when-do', 'on an event: one act (act wave:them --yes, a habit), or wake "<why>"; steps take a time, a calendar item or \'{"event":"souls:said"}\'');
  // Acts or steps: the schedule's entry, at a time or on an event (once), sent by the client with no turn.
  const at = when.time ?? JSON.stringify(when.rule.when);
  if (verb === 'act') {
    if (!does.length) return refused('rule-usage', 'act <act> [<act>...]: as `act` takes them, best first');
    if (name !== undefined || tellEnd || onRefused !== undefined) return refused('rule-usage', '--name, --tell-end and --refused are for steps');
    return { local: 'rule', do: 'add', when: at, does: `act ${does.join(' ')}`, until, missed };
  }
  const steps = [verb, ...does];
  return { local: 'rule', do: 'add', when: at, steps, ...(name !== undefined ? { name } : {}), ...(tellEnd ? { tellEnd } : {}), ...(onRefused !== undefined ? { onRefused } : {}), until, missed };
}

/** A habit's words as its request, checked here; without the owner's yes, refused with the question to ask. */
function habitRequest({ when, does, every, within, yes }, env) {
  if (does.length !== 1) return refused('habit-act', 'one act: a gesture (wave), one at who caused it (wave:them), or a walk (walk:them, "walk:<place>")');
  const metres = within === undefined ? undefined : /^\d{1,3}m?$/.test(within) ? parseInt(within, 10) : NaN;
  const rule = { when, act: does[0], ...(every !== undefined ? { every } : {}), ...(metres !== undefined ? { within: metres } : {}) };
  let h;
  try { h = parseHabit(rule); } catch (e) { return { refused: e.code ?? 'rule-usage', detail: String(e.message).replace(`${e.code}: `, '') }; }
  if (metres !== undefined && h.within === undefined) return refused('unknown-flag', '--within: only for "soul-arrives"');
  if (env.SOULS_AWAY_TURN_ID || env.SOULS_AWAY_GENERATION) return refused('habit-owner-only', 'An unattended turn cannot add a habit; ask your owner in chat.');
  if (!yes) {
    return { ...refused('habit-needs-owner-yes', 'Ask your owner first, in these words; on their yes run the same command with --yes.'),
      ask: `May your Soul do this by itself, with no turn of mine: ${habitActSaid(h.act)}, ${habitWhen(h)}, at most once in ${lengthSaid(h.every)}${does[0].endsWith(':them') || h.within ? ' for the same Soul' : ''}? It leaves it out while it is busy. It stays until you end it. \`rule\` shows what it did, and you can end it any time.` };
  }
  return { req: { op: 'habit', do: 'add', rule } };
}

/** What a rule does, in one line an owner reads: when, and what then. */
function saysOf(r) {
  const at = r.item ? 'when the calendar item starts' : r.every ? `every ${r.every}` : r.world ? `at ${r.world} in the world` : r.at ? `at ${r.at}` : r.when?.filter ? 'when what it looks for changes'
    : r.when?.thing ? 'when a thing changes' : r.when?.event ? `when ${[].concat(r.when.event).join(' or ')} happens` : 'when it is due';
  if (r.do === 'acts') return `By itself, ${at}: ${r.acts.join(', else ')}.`;
  if (r.do === 'steps') return `By itself, ${at}: ${(r.steps ?? r.plan).join(', then ')}.`;
  if (r.do === 'wake') return `Its agent is woken ${at}${r.why ?? r.wake ? `: ${r.why ?? r.wake}` : ''}.`;
  return `By itself, it accepts ${r.when?.fields?.[2] ?? 'any'} offers${r.when?.from ? ` from ${r.when.from.join(', ')}` : ''}, ${r.fired} of ${r.max} times so far, until ${r.expiresAt}.`;
}

/** A schedule entry as `rule` lists it. */
const fromSchedule = (e) => ({ ...e, do: e.acts ? 'acts' : e.plan ? 'steps' : 'wake', costs: e.acts ? COSTS.acts : e.plan ? COSTS.plan : COSTS.wake });

/** Every rule of a Soul, from its schedule file and its client's saved state (as `automation` reads them). */
export function rulesOf(soulDir, state, now) {
  const read = readSchedule(join(soulDir, 'memory', 'schedule.md'));
  const schedule = listed(read, state.schedule?.marks ?? {}, now);
  const wakes = (state.wake?.rules ?? []).filter((r) => r.expiresAt === null || r.expiresAt > now)
    .map((r) => ({ id: r.id, when: r.filter ? { filter: r.filter } : r.when, do: 'wake', by: ruleMaker(r), why: r.why, ...(r.called ? { called: true } : {}),
      every: everyText(everyOf(r)), today: todayOf(r, now), costs: COSTS.wake,
      ...(r.expiresAt !== null && r.expiresAt !== undefined ? { expiresAt: new Date(r.expiresAt).toISOString() } : {}) }));
  const reflexes = (state.reflex?.rules ?? []).filter((r) => r.expiresAt > now && r.fired < r.max)
    .map((r) => ({ id: r.id, when: r.when, do: 'accept', send: r.send, fired: r.fired, max: r.max, expiresAt: new Date(r.expiresAt).toISOString(), costs: COSTS.accept }));
  const habits = (state.habits?.rules ?? []).map((r) => ({ ...shownHabit(r, now), costs: COSTS.habit }));
  return { rules: [...habits, ...[...schedule.entries.map(fromSchedule), ...wakes, ...reflexes].map((r) => ({ id: r.id, says: saysOf(r), ...r }))], bad: schedule.bad ?? read.bad };
}

/** The client's saved state (`<runtime>/state.json`), or none. */
export function savedState(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return {}; }
}

/**
 * The Soul's own part of `rule`: list, add to its schedule, remove from it. `soulDir` is the Soul's folder,
 * `stateFile` its client's saved state; `home` keeps the lock of a change.
 */
export function ruleLocal(asked, { home, soulDir, stateFile, now = Date.now(), env = process.env }) {
  const file = join(soulDir, 'memory', 'schedule.md');
  if (asked.do === 'list') {
    const { rules, bad } = rulesOf(soulDir, savedState(stateFile), now);
    const { missed = [], skips = {}, skipped = [] } = savedState(stateFile).schedule ?? {};
    // souls#7216: each steps rule's runs skipped at a refused step (counted), and the latest of them
    const { discarded = 0 } = savedState(stateFile).wake ?? {}; // #8804: wakes dropped because too many waited
    return { rules: rules.map((r) => (skips[r.name ?? r.id] ? { ...r, skipped: skips[r.name ?? r.id] } : r)), ...(bad?.length ? { bad } : {}), ...(missed.length ? { missed } : {}), ...(skipped.length ? { skipped } : {}), ...(discarded ? { discarded } : {}),
      ...(rules.length ? {} : { say: 'No rules. rule add "<when>" <do> adds one: acts or steps cost no turn; a wake costs one.' }) };
  }
  if (asked.do === 'remove') return { removed: shown(removeEntry(file, asked.id, { as: addingAs(env), home })) };
  if (asked.steps) newPlan(asked.steps, now); // each step read now, so a wrong one is refused here by name, not when due
  else actsAsSet(parseDo(asked.does ?? '').acts ?? []); // soulsimulation#9535: refused now, not when due
  const e = addEntry(file, { when: asked.when, does: asked.steps ? `plan ${JSON.stringify(asked.steps)}` : asked.does,
    until: asked.until, missed: asked.missed, name: asked.name, tellEnd: asked.tellEnd, refused: asked.onRefused, by: addingAs(env) }, now, { home });
  const added = fromSchedule(shown(e));
  const each = e.interval || e.every ? 'each time' : 'when it is due';
  const onRefused = { skip: 'a refused step skips that run and the next runs (rule lists it)', stop: 'you are woken if a step is refused, and its next runs wait for you', wake: 'you are woken if a step is refused' }[e.refused ?? REFUSED[0]];
  return { added, then: added.do === 'wake' ? `end your turn: it wakes you ${each}, within your budget`
    : `end your turn: your client ${added.do === 'steps' ? 'runs the steps' : 'sends the acts'} ${each}, with no turn of yours${added.do === 'steps' ? `; ${onRefused}` : ''}` };
}
