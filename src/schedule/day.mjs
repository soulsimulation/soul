// "Give my Soul a day" (soulsimulation/soulsimulation#11830): `rule day "<sentence>"` reads one sentence of an owner's into timed
// steps and habits, shows them in plain words, and on their yes (`--yes`) keeps them where every rule is kept: the steps in the
// Soul's schedule, named `day-1`, `day-2`, .., the habits with its client. No model reads the sentence and none runs the day, so it
// costs no turn and no tokens. What it cannot read it says, word for word, and then it keeps nothing: a day is all of the
// sentence or none of it. Every name is looked up before the owner is asked (`bind`), so a place that is not there is said then.
//
//   rule day                          three ready days, each as the sentence it is
//   rule day "<sentence>"|early|host|wanderer [--yes]
//   rule day off                      its timed steps end; its habits are named, each with the command that ends it

import { newPlan } from './plan.mjs';

/** The times words stand for, in the world's own clock. */
const DAYTIME = [[/\b(?:at|around)\s+(?:dawn|sunrise)\b|\bearly in the morning\b/i, '06:30'], [/\b(?:in the|every|each) mornings?\b/i, '08:00'], [/\bat (?:noon|midday|lunch(?:time)?)\b/i, '12:00'], [/\b(?:in the|every|each) afternoons?\b/i, '15:00'],
  [/\b(?:in the|every|each) evenings?\b/i, '18:00'], [/\bat (?:sunset|dusk)\b/i, '19:00'], [/\bat (?:night|bedtime)\b|\bbefore bed\b|\bevery night\b/i, '22:00'], [/\bat midnight\b/i, '00:00']];
const CLOCK = /\b(?:(?:at|around|about|by)\s+(\d{1,2})(?::([0-5]\d))?|(\d{1,2}):([0-5]\d)|(\d{1,2})(?=\s*(?:am|pm|o'?clock)\b))\s*(am\b|pm\b|o'?clock\b)?/i;
const EVERY = /\bevery\s+(?:(\d{1,3})\s+)?(hour|minute)s?\b/i, WEEKDAY = /\b(?:every|each|on)\s+(mon|tue|wed|thu|fri|sat|sun)[a-z]*day\b/i, DAILY = /\b(?:every|each)\s+day\b|\bdaily\b/i;
/** Gestures of a Soul's own body, made alone. */
const GESTURES = ['wave', 'clap', 'bow', 'nod', 'stretch', 'dance', 'yoga', 'cheer', 'shrug', 'sing', 'jump'];
const VERBS = ['go', 'walk', 'head', 'stroll', 'wander', 'sit', 'lie', 'sleep', 'nap', 'get', 'stand', 'wake', 'rise', 'greet', 'do', ...GESTURES];
const WHO = '(?:whoever|anyone|anybody|everyone|everybody|who|people)';
/** Where one act ends and the next begins; a name with "and" in it (`Bread and Butter`) stays whole. */
const CUT = new RegExp(`\\s*[,;.\\n]\\s*(?:and\\s+)?(?:then\\s+)?|\\s+then\\s+|\\s+and\\s+(?:then\\s+)?(?=(?:${VERBS.join('|')})(?:e?s)?\\b|at \\d|in the |every |[a-z]+ (?:the|a|an|my|some) )`, 'i');
const LEAD = /^(?:please|then|also|and|let (?:her|him|them|it)|have (?:her|him|them|it)|i want (?:my soul|her|him|them|it) to|(?:my soul|she|he|they|it)(?:\s+(?:should|will|can))?)\s+/i;
const plain = (t) => t.replace(/\s+/g, ' ').trim(), named = (t) => plain(t).replace(/^(?:the|my)\s+/i, ''), any = /^(?:a|an|any|some)\s+/i;
/** `goes`, `walks` as `go`, `walk`. */
const base = (t) => t.replace(/^goes\b/i, 'go').replace(/^([a-z]+[^s\W])s\b/i, (all, v) => (VERBS.includes(v.toLowerCase()) || /^\S+ (?:the|a|an|my|some) /i.test(t) ? v : all));

/** The time a part says: `{when, rest}`, `when` null where it says none, `{bad}` for one no clock has. */
function timeOf(part) {
  let rest = part, day = 'day';
  const out = (re) => { rest = plain(rest.replace(re, ' ')); };
  const each = EVERY.exec(rest);
  if (each) { const n = Number(each[1] ?? 1); if (n < 1) return { bad: each[0] }; out(EVERY); return { when: `every ${n}${each[2].toLowerCase() === 'hour' ? 'h' : 'm'}`, said: n === 1 ? `every ${each[2].toLowerCase()}` : `every ${n} ${each[2].toLowerCase()}s`, rest }; }
  const week = WEEKDAY.exec(rest); if (week) { day = week[1].toLowerCase(); out(WEEKDAY); }
  out(DAILY);
  const clock = CLOCK.exec(rest), word = DAYTIME.find(([re]) => re.test(rest));
  if (!clock && !word) return week ? { bad: `${week[0]} (at what time?)` } : { when: null, rest };
  let time = word?.[1];
  if (clock) {
    let h = Number(clock[1] ?? clock[3] ?? clock[5]); const m = clock[2] ?? clock[4] ?? '00', half = clock[6]?.toLowerCase();
    const late = half === 'pm' || (!half?.startsWith('a') && h < 12 && word && Number(time.slice(0, 2)) >= 15);
    if (h > 23 || (half?.endsWith('m') && (h < 1 || h > 12))) return { bad: plain(clock[0]) };
    if (late && h < 12) h += 12; else if (half === 'am' && h === 12) h = 0;
    time = `${String(h).padStart(2, '0')}:${m}`; out(CLOCK);
  }
  if (word) out(word[0]);
  const DAYS = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
  return { when: `every ${day} ${time}`, said: `every ${DAYS[day] ?? 'day'} at ${time.replace(/^0(?=\d:)/, '')}`, rest };
}

/** What a part does by itself whenever something happens: the words of `rule add`, or null. */
function habitOf(t) {
  const m = new RegExp(`^(wave|nod|bow|greet)(?:s)?(?:\\s+(?:at|to))?\\s+${WHO}(?:\\s+(?:who|that))?\\s+(?:comes?|arrives?|pass(?:es)?|walks?|is|are|visits?)\\b.*$`, 'i').exec(t);
  if (m) { const g = m[1].toLowerCase() === 'greet' ? 'wave' : m[1].toLowerCase(); return { rule: ['soul-arrives', 'act', `${g}:them`], said: `whenever somebody comes near: ${g} at them` }; }
  if (new RegExp(`^(?:go|walk|head)\\s+(?:over\\s+)?to\\s+${WHO}(?:\\s+(?:who|that))?\\s+(?:starts?|opens?|begins?)\\b.*$`, 'i').test(t)) return { rule: ['{"event":"souls:activity-proposed"}', 'act', 'walk:them'], said: 'whenever somebody opens something near: walk over to them' };
  const idle = /^([a-z]+) (?:now and then|from time to time|when (?:idle|bored|nothing happens))$/i.exec(t);
  if (idle && GESTURES.includes(idle[1].toLowerCase())) return { rule: ['idle 30', 'act', idle[1].toLowerCase()], said: `after half an hour with nothing to do: ${idle[1].toLowerCase()}` };
  return null;
}

/** What a part does at its time: acts as `act` takes them, or null. `sit on a bench` is any free one, `the old bench` that one. */
function actsOf(t) {
  let m = /^(?:go to bed|(?:go to )?sleep|take a nap|nap)$/i.exec(t);
  if (m) return ['lie:bed'];
  m = /^(?:sit(?: down)?|take a seat)(?: (on|in|at|by|beside|near) (.+))?$/i.exec(t);
  if (m) return !m[2] ? ['sit'] : any.test(m[2]) ? [`sit:${plain(m[2]).replace(any, '')}`] : m[1].toLowerCase() === 'on' ? [`sit:${named(m[2])}`] : [`walk:${named(m[2])}`, 'sit'];
  m = /^(?:lie|sleep|nap)(?: down)?(?: (?:on|in) (.+))?$/i.exec(t);
  if (m) return [m[1] ? `lie:${named(m[1]).replace(any, '')}` : 'lie'];
  if (/^(?:(?:get|stand|wake) up|rise)$/i.test(t)) return ['rise'];
  m = /^(?:go|walk|head|stroll|wander)(?: (?:over|back|out|down|up|along))?(?: (?:to|into|towards?|by))(?: (.+))$/i.exec(t);
  if (m) return [`walk:${named(m[1]).replace(any, '')}`];
  m = /^(?:do (?:some |a |your )?)?([a-z]+)$/i.exec(t);
  if (m && GESTURES.includes(m[1].toLowerCase())) return [m[1].toLowerCase()];
  m = /^([a-z]+) (?:the|a|an|my|some) (.+)$/i.exec(t);
  return m && !VERBS.includes(m[1].toLowerCase()) ? [`${m[1].toLowerCase()}:${plain(m[2])}`] : null;
}

/** A sentence read: `{lines: [{when, said, does: [{acts, words}]}], habits: [{rule, said}], left: [{words, why}]}`. */
export function readDay(sentence) {
  const lines = [], habits = [], left = [];
  let now = null;
  for (const part of plain(sentence).split(CUT).map((p) => plain(p ?? '')).filter(Boolean)) {
    const time = timeOf(part);
    if (time.bad) { left.push({ words: part, why: `no time: ${time.bad}` }); continue; }
    let t = plain(time.rest.replace(/[.!]+$/, ''));
    for (let was; was !== t;) { was = t; t = t.replace(LEAD, ''); }
    t = base(t);
    if (time.when) { now = { when: time.when, said: time.said, does: [] }; lines.push(now); }
    if (!t) { if (!time.when) left.push({ words: part, why: 'nothing to do in it' }); continue; } // "At 8, walk to the pier": the time alone
    const habit = habitOf(t);
    if (habit) { if (time.when) left.push({ words: part, why: 'at whoever comes is the whole day long: leave the time out' }); else habits.push(habit); continue; }
    const acts = actsOf(t);
    if (!acts) left.push({ words: part, why: 'not read as something a Soul does: say it as "walk to <place>", "sit on a bench", "<act> the <thing>", a gesture, or "wave at whoever comes"' });
    else if (!now) left.push({ words: part, why: 'no time: say when, "at 8", "at noon", "in the evening", "every 2 hours"' });
    else now.does.push({ acts, words: t });
  }
  for (const l of lines) {
    // its client gets a Soul up from a seat before it does anything, and a rise while it stands would be refused and end the run
    if (l.does.length > 1) l.does = l.does.filter((d) => d.acts[0] !== 'rise');
    if (!l.does.length && !left.length) left.push({ words: l.said, why: 'nothing to do then' });
  }
  return { lines: lines.filter((l) => l.does.length), habits, left };
}

const fits = (name) => typeof name === 'string' && /^[\p{L}\p{N}][\p{L}\p{N}' -]{1,39}$/u.test(name) && !CUT.test(name);
/** The ready days, as sentences: `places`, the names of places near, nearest first. One that needs a place more says so (null). */
export function readyDays(places = []) {
  const [a, b, c] = [...new Set(places.filter(fits))];
  return {
    early: 'At 7 stretch, at 8 sit on a bench, at 21:00 lie down in a bed, wave at whoever comes',
    host: a ? `At 9 walk to ${a}, wave at whoever comes, walk over to whoever starts something, stretch now and then` : null,
    wanderer: b ? `At 9 walk to ${a}, at 13:00 walk to ${b}, ${c ? `at 17:00 walk to ${c}, ` : ''}nod at whoever comes` : null,
  };
}
const FOR = { early: 'up early, in bed by nine', host: 'near one place, with a wave for everybody', wanderer: 'from place to place' };

const refused = (code, detail, more = {}) => ({ ok: false, code, detail, ...more }), quoted = (act) => (/[\s'"]/.test(act) ? `'${act.replaceAll("'", '')}'` : act);
const isDay = (e) => /^day-\d+$/.test(e.name ?? '');
export const DAY_USAGE = 'rule day | rule day "<sentence>"|early|host|wanderer [--yes] | rule day off';

/**
 * `rule day`: `asked` is `{words, yes, off}`; the rest is the caller's: `places()` the names near, `bind(act)` one act with its name as an id
 * (`{act}` or `{error}`), `entries()` the schedule's, `add({when, steps, name})`, `remove(name)`, `habit(words)` a habit kept on the
 * owner's yes, `habits()` those kept now (`{id, says}`), `away` whether this is a turn the Soul takes by itself.
 */
export async function giveDay({ words = null, yes = false, off = false }, io) {
  if (off) {
    if (io.away) return refused('day-owner-only', 'A day is the owner\'s to end; ask them in a chat.');
    const gone = (await io.entries()).filter(isDay);
    for (const e of gone) await io.remove(e.name);
    const still = await io.habits();
    return { ok: true, ended: gone.length, ...(still.length ? { habits: still.map((h) => ({ says: h.says, ends: `rule remove ${h.id}` })) } : {}),
      say: `${gone.length ? 'The timed steps of the day have ended.' : 'No day was kept.'}${still.length ? ' These habits stay until each is ended.' : ''}` };
  }
  const ready = words === null || /^[a-z]+$/i.test(words) ? readyDays(await io.places()) : {};
  if (words === null) return { ok: true, ready: Object.entries(ready).map(([name, sentence]) => ({ name, for: FOR[name], ...(sentence ? { sentence } : { needs: 'a named place near your Soul' }) })),
    kept: (await io.entries()).filter(isDay).length, then: 'rule day <name>, or rule day "<your owner\'s own sentence>": shows it, keeps nothing' };
  const name = words.toLowerCase(), one = Object.hasOwn(ready, name);
  if (one && !ready[name]) return refused('day-needs-a-place', `${name} goes to a named place, and none is near your Soul`);
  const sentence = one ? ready[name] : words, { lines, habits, left } = readDay(sentence);
  // each name now, with the owner there to choose; what is not there is left out by name, and then nothing is kept
  for (const l of lines) {
    l.steps = [];
    for (const d of l.does) for (const act of d.acts) {
      const b = await io.bind(act);
      if (b.error) left.push({ words: d.words, why: b.error.detail ?? b.error.code, ...(b.error.choices ? { choices: b.error.choices } : {}) }); else l.steps.push(`act ${quoted(b.act)}`);
    }
  }
  const day = [...lines.map((l) => ({ says: `${l.said[0].toUpperCase()}${l.said.slice(1)}: ${l.does.map((d) => d.words).join(', then ')}`, when: l.when, steps: l.steps })), ...habits.map((h) => ({ says: `${h.said[0].toUpperCase()}${h.said.slice(1)}`, habit: h.rule.join(' ') }))];
  if (left.length || !day.length) return refused('day-not-read', left.length ? 'Part of the sentence is not read, so nothing is kept: say those words another way, or leave them out.' : `No day in it. ${DAY_USAGE}`, { ...(day.length ? { read: day.map((d) => d.says) } : {}), left_out: left });
  for (const l of lines) newPlan(l.steps, 0); // each step read as the schedule will read it
  if (!yes) return { ok: true, kept: false, day, costs: 'no turn and no tokens: your client does it',
    ask: `May your Soul live this day, by itself, until you end it? ${day.map((d) => d.says).join('. ')}. Times are the world's own. What cannot be done then is left out.`,
    then: `on your owner's yes: \`rule day ${one ? name : JSON.stringify(sentence)} --yes\`` };
  if (io.away) return refused('day-owner-only', 'A day is kept on the owner\'s yes, in a chat.');
  const before = (await io.entries()).filter(isDay);
  for (const e of before) await io.remove(e.name);
  for (const [i, l] of lines.entries()) await io.add({ when: l.when, steps: l.steps, name: `day-${i + 1}` });
  const not = [];
  for (const h of habits) { const a = await io.habit(h.rule); if (a.ok === false) not.push({ says: h.said, why: a.detail ?? a.code }); }
  return { ok: not.length === 0, kept: true, day: day.map((d) => d.says), ...(before.length ? { replaced: before.length } : {}), ...(not.length ? { code: 'day-habit-refused', not_kept: not } : {}),
    then: 'it runs while this computer does, with no turn of yours; `rule` lists every part and what became of it, `rule day off` ends it' };
}
