// K51 (#6203; docs/design/multi-soul-director.md sections 2 to 4): `cast`, every Soul of the home at a glance, for
// a director looking after several without filling its context.
//
//   cast            one line per Soul (name, id, world, place, what its body is doing, plan, next wake, items
//                   waiting, missed, last turn and turns in 24 h, K59: its charged turns against its share of the
//                   day, the copy's age), and once the home's budget left,
//                   whether a listener is attached and whether automation is paused. souls#6439: a Soul with items
//                   waiting and no listener is unattended: its line says `listener: none since <span> ago`, and the
//                   home's line starts `UNATTENDED: <k> Souls, <n> items waiting, no listener since <span> ago`.
//                   souls#6437: a running Soul's line says `up <span>` (its process's time since start), and the
//                   home's line ends `memory <n> MB in <k> processes` (what the running processes hold in all)
//                   soulsimulation#9535: a line that would be cut leaves out what is as usual first, never its end. Where
//                   the lines do not fit the answer, each is the short one, so ten Souls are all shown
//   cast --json     the same facts as data
//   Mira,Bo cast    those Souls alone (soulsimulation#9535)
//
// A read: each running client is asked `status` once (peek, cast), all at once, with a short timeout; it takes
// nothing and sends nothing to a world, and a Soul whose client is down is never started: its last known place and
// doing come from runtime/cast.json, kept here each time cast saw it running. soulsimulation#8629: a Soul whose client
// does not answer within ASK_MS while its lock names a live process is `not answering` (a slow client on a loaded
// machine), not `down`, which stays for no lock or an ended process; its facts are the last known, as for a down one.

import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { request } from '../daemon/client.mjs';
import { runtimeOf } from './home.mjs';
import { listed, readSchedule } from '../schedule/schedule.mjs';
import { planFile, readPlan, stateOf } from '../schedule/plan.mjs';
import { budgetOf, chargedToday, homeSouls, readAutomation, readTurns, readWishes, sharesOf } from '../wake/turns.mjs';
import { listeningOf } from '../daemon/stream-lines.mjs';
import { alive } from '../away/state.mjs';

export const LINE_MOST = 200, ANSWER_MOST = 2000, ASK_MS = 700;
/** The least room a short line has: with less each, the last Souls are counted, not shown. */
export const SHORT_LEAST = 90;
const DAY_MS = 86_400_000;
const ask = (home) => (soul, req) => request(runtimeOf(home, soul).socket, req, ASK_MS);
const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')) ?? {}; } catch { return {}; } };
const iso = (t) => (Number.isFinite(t) ? new Date(t).toISOString() : null);

/** A span as a person says it: 40s, 12m, 3h, 2d. */
export function span(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)}m` : s < 172_800 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86_400)}d`;
}

/** `text` cut to at most `most` UTF-8 bytes, at a character, marked with `~` when cut. */
export function clip(text, most) {
  const t = String(text);
  if (Buffer.byteLength(t) <= most) return t;
  let out = '';
  for (const ch of t) { if (Buffer.byteLength(out + ch) > most - 1) break; out += ch; }
  return `${out}~`;
}

function remember(home, soul, seen) {
  const file = join(runtimeOf(home, soul).dir, 'cast.json');
  try {
    writeFileSync(`${file}.tmp`, JSON.stringify(seen) + '\n', { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
  } catch { /* a read: a cache that cannot be kept is not kept */ }
}

/** One Soul's facts. `row` is listSouls's {id, name, world}. */
async function soulFacts(home, row, { askSoul, now, turns, share }) {
  const soul = row.id, rt = runtimeOf(home, soul);
  let status = null;
  try { status = await askSoul(soul, { op: 'status', peek: true, cast: true }); } catch { /* not running */ }
  const running = status?.ok === true && status.soul === soul;
  // #8629: no answer in time, but its lock names a live process: running, not answering (else down).
  const client = running ? 'running' : alive(readJson(rt.lock).pid) ? 'not answering' : 'down';
  const saved = readJson(rt.state);
  if (running && status.cast) remember(home, soul, { place: status.cast.place ?? null, doing: status.cast.doing ?? null, at: now });
  const known = running ? null : readJson(join(rt.dir, 'cast.json'));
  const entries = listed(readSchedule(join(home, 'souls', soul, 'memory', 'schedule.md')), saved.schedule?.marks ?? {}, now).entries;
  const waitingEntries = entries.filter((e) => e.status === 'waiting');
  const due = (e) => e.at !== undefined && Date.parse(e.at) <= now;
  // Missed: marked so by the client, and, with no client running, those whose time came with nothing to send them
  // (#8629: a client that is not answering is running and may still send them).
  const missed = entries.filter((e) => e.status === 'missed').length + (client === 'down' ? waitingEntries.filter(due).length : 0);
  const next = waitingEntries.filter((e) => e.at !== undefined && !due(e)).map((e) => Date.parse(e.at)).sort((a, b) => a - b)[0];
  const plan = stateOf(readPlan(planFile(home, soul)));
  const mine = turns.filter((t) => Array.isArray(t.souls) && t.souls.includes(soul) && t.at <= now);
  // souls#6438: whether a listener holds the Soul, which (`next` or `stream`) and since when.
  const by = !running ? null : status.listener?.next ? 'next' : (status.listener?.streams ?? 0) > 0 ? 'stream' : null;
  // souls#6439: the last moment one was attached, and the owner's answer (`listening no`: off, by their choice).
  const last = running ? status.listener?.last ?? null : iso(saved.listenerLast);
  // `next --now` holds a Soul with no moment it began: none is said, never one since 1970.
  const began = (t) => (Date.parse(t) > 0 ? t : null);
  const answer = (running ? status.listener?.answer : listeningOf(join(home, 'souls', soul))?.answer) ?? null;
  const listener = { attached: by !== null, by, since: by === 'next' ? began(status.listener.next.since) : by === 'stream' ? status.listener.since ?? null : null, last, answer };
  // What waits for a listener: the `next` queue's items not yet taken (waiting, handed) and the wakes queued or held.
  const wakesSaved = (saved.wake?.queue ?? []).length + (saved.wake?.held ?? []).reduce((n, g) => n + (g.wakes?.length ?? 0), 0);
  const waiting = running && status.waiting ? { items: status.waiting.items ?? 0, wakes: status.waiting.wakes ?? 0 }
    : { items: (saved.next?.items ?? []).filter((i) => i.state === 'waiting' || i.state === 'handed').length, wakes: wakesSaved };
  return {
    id: soul, name: row.name ?? null, world: row.world ?? status?.world ?? null, client,
    place: running ? status.cast?.place ?? null : known.place ?? null, doing: running ? status.cast?.doing ?? null : known.doing ?? null,
    ...(running ? {} : { lastKnownAt: iso(known.at) }),
    plan: plan && (plan.status === 'running' || plan.status === 'paused')
      ? { id: plan.id, status: plan.status, ...(plan.step ? { step: plan.step } : {}), of: plan.of, ends: plan.ends } : null,
    nextWake: iso(next), waiting, missed, wishes: readWishes(join(home, 'souls', soul)).wishes.map(({ n, words }) => ({ n, words })),
    lastTurn: iso(mine.at(-1)?.at), turns24h: mine.filter((t) => now - t.at < DAY_MS).length, share,
    copyAgeMs: running ? status.cast?.ageMs ?? null : null, listener,
    clientVersion: running ? status.daemonClient?.version ?? null : null, // #6436: the client this Soul's process runs
    // souls#6437: its process's resident memory and time since it started, from the same `status`
    rssBytes: running && Number.isFinite(status.rssBytes) ? status.rssBytes : null, upMs: running && Number.isFinite(status.upMs) ? status.upMs : null,
  };
}

/** souls#6439: a Soul is unattended when items wait for it and no listener is attached, unless its owner said
 *  `listening no`. */
export const unattendedSoul = (s) => !s.listener.attached && s.listener.answer !== 'no' && s.waiting.items + s.waiting.wakes > 0;

/** souls#6439: the home's unattended Souls, the items waiting for them, and since when none of them was listened to
 *  (the latest of their last listeners; null when none ever was). Read by `cast` and the dashboard alike. */
export function unattendedOf(souls) {
  const un = souls.filter(unattendedSoul), lasts = un.map((s) => s.listener.last).filter(Boolean).sort();
  return { souls: un.length, items: un.reduce((n, s) => n + s.waiting.items + s.waiting.wakes, 0), since: un.length ? lasts.at(-1) ?? null : null };
}

/** The listener part of a Soul's line: how long one has held it, off by the owner's word, or none since when. */
function listenerWords(s, now) {
  const l = s.listener;
  if (l.attached) return `listening ${l.since ? span(now - Date.parse(l.since)) : ''}`.trim();
  if (l.answer === 'no') return 'listening off';
  if (!unattendedSoul(s)) return null;
  return l.last ? `listener: none since ${span(now - Date.parse(l.last))} ago` : 'listener: never';
}

/** `parts` (`{text, go?}`) as one line of at most `most` bytes: while it is over, the part with the highest `go` is left
 *  out (none: never). */
function fitted(parts, most) {
  let left = parts.filter(Boolean);
  const line = () => `${left[0].text}: ${left.slice(1).map((p) => p.text).join(' | ')}`;
  while (Buffer.byteLength(line()) > most) {
    const go = Math.max(...left.map((p) => p.go ?? 0));
    if (go <= 0) break;
    left = left.filter((p) => (p.go ?? 0) !== go);
  }
  return line();
}

/**
 * One Soul's line, at most `most` bytes. Over it, what is as usual goes first (its process's time, a fresh copy, no
 * plan, no wake), then its turns and its wish; whether it is listened to stays. `short`: the line of a home whose Souls
 * do not all fit: the same facts in fewer words, no ids of things, no id where its name is its alone (`named`), and no
 * world where the home's line says it (`world` false).
 */
export function lineOf(s, now, homeClient = null, { most = LINE_MOST, short = false, named = false, world = true, wide = 48 } = {}) {
  const bare = (t) => (short ? t.replace(/ \([0-9a-f]{8,}-\d+\)/g, '') : t);
  const where = `${clip(bare(s.place ?? 'place unknown'), wide)}; ${clip(bare(s.doing ?? 'doing unknown'), wide)}`;
  const state = s.client === 'running' ? where : `${s.client === 'not answering' ? 'NOT ANSWERING' : 'DOWN'}, last known ${s.lastKnownAt ? `${span(now - Date.parse(s.lastKnownAt))} ago: ${where}` : 'never'}`;
  const plan = s.plan ? `plan ${s.plan.status === 'paused' ? 'paused ' : ''}${s.plan.step ? `step ${s.plan.step} of ${s.plan.of}` : `of ${s.plan.of}`}${s.plan.ends ? `, ends in ${span(Date.parse(s.plan.ends) - now)}` : ''}` : 'no plan';
  const wake = s.nextWake ? `wake in ${span(Date.parse(s.nextWake) - now)}` : 'no wake';
  const ago = s.lastTurn ? `${span(now - Date.parse(s.lastTurn))} ago` : 'never';
  const last = short ? `turn ${ago}, ${s.share.charged} of ${s.share.n} charged` : `last turn ${ago}, ${s.turns24h} in 24h, ${s.share.charged} charged of its share ${s.share.n}`;
  const heard = listenerWords(s, now), waiting = s.waiting.items + s.waiting.wakes, wish = s.wishes?.at(-1);
  const who = `${clip(s.name ?? s.id, 32)}${short && named ? '' : ` ${s.id}`}${world ? ` ${clip(s.world ?? 'no world', 24)}` : ''}`;
  const line = fitted([{ text: who }, { text: state }, s.upMs !== null && { text: `up ${span(s.upMs)}`, go: 9 },
    { text: plan, go: s.plan ? 0 : 7 }, { text: wake, go: s.nextWake ? 2 : 6 }, { text: `${waiting} waiting`, go: waiting ? 0 : 5 },
    s.missed && { text: `${s.missed} missed` }, { text: last, go: 3 }, heard && { text: heard },
    wish && { text: `wish ${wish.n}: ${clip(wish.words, 40)}`, go: 1 },
    s.copyAgeMs !== null && { text: `copy ${span(s.copyAgeMs)}`, go: s.copyAgeMs < 60_000 ? 8 : 4 },
    // #6436: named only when the process runs another client than the home's installed one
    s.clientVersion && homeClient && s.clientVersion !== homeClient && { text: `client ${s.clientVersion}`, go: 4 }], most);
  // still over: the short words, then its place and doing cut shorter; the end is cut only where that is not enough
  if (Buffer.byteLength(line) > most && (!short || wide > 16)) return lineOf(s, now, homeClient, { most, short: true, named, world, wide: short ? wide - 8 : wide });
  return clip(line, most);
}

/** The whole view. `souls` are listSouls's rows; `askSoul` and `now` are for tests. */
export async function castView({ home, souls, askSoul = ask(home), now = Date.now() }) {
  const settings = readAutomation(home), turns = readTurns(home), b = budgetOf(settings, turns, now);
  // K59: each Soul's charged turns in the last day against its share of the day.
  const used = chargedToday(turns, now), shares = sharesOf(settings, homeSouls(home, [...souls.map((r) => r.id), ...used.keys()]));
  const share = (id) => ({ charged: used.get(id) ?? 0, n: shares.get(id).n, set: shares.get(id).set });
  const each = await Promise.all(souls.map((row) => soulFacts(home, row, { askSoul, now, turns, share: share(row.id) })));
  const listening = each.filter((s) => s.listener.attached).map((s) => s.id);
  // souls#6437: the memory the home's processes hold in all, of those that answered with it.
  const held = each.filter((s) => s.rssBytes !== null), memory = { bytes: held.reduce((n, s) => n + s.rssBytes, 0), processes: held.length };
  return { ok: true, memory, paused: settings.paused, ...(settings.unread ? { unread: settings.unread } : {}), budget: { hour: b.hour, day: b.day, hourLeft: b.hourLeft, dayLeft: b.dayLeft, nextAt: iso(b.nextAt) },
    listener: { attached: listening.length > 0, souls: listening }, unattended: unattendedOf(each), souls: each };
}

/** The lines: the home's once, then one per Soul, in at most ANSWER_MOST characters (an agent app can hand a turn no
 *  more of a command's output: help/harness/hermes.md). soulsimulation#9535: where they do not fit, each is the short
 *  line, in an even share of the room, so ten Souls are all shown; with under SHORT_LEAST each, the last are counted. */
export function castLines(view, now, homeClient = null) {
  const { budget: b, unattended: u } = view;
  const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const alone = u.souls ? `UNATTENDED: ${plural(u.souls, 'Soul')}, ${plural(u.items, 'item')} waiting, ${u.since ? `no listener since ${span(now - Date.parse(u.since))} ago` : 'never listened to'} | ` : '';
  const home = `${alone}${view.souls.length} Soul${view.souls.length === 1 ? '' : 's'} | budget ${b.hourLeft} of ${b.hour} left this hour, ${b.dayLeft} of ${b.day} today` +
    ` | ${view.listener.attached ? `listener attached (${view.listener.souls.length})` : 'no listener attached'} | automation ${view.unread ? `stopped: ${view.unread}` : view.paused ? 'paused' : 'running'}` +
    ` | memory ${Math.round(view.memory.bytes / 1048576)} MB in ${view.memory.processes} process${view.memory.processes === 1 ? '' : 'es'}`;
  const whole = { ok: true, home, souls: view.souls.map((s) => lineOf(s, now, homeClient)) };
  const size = (a) => JSON.stringify(a).length;
  if (size(whole) <= ANSWER_MOST) return whole;
  const first = view.souls[0].world, one = first && view.souls.every((s) => s.world === first) ? `world ${clip(first, 48)} | ` : '';
  const single = (s) => Boolean(s.name) && view.souls.filter((o) => o.name?.toLowerCase() === s.name.toLowerCase()).length === 1;
  const answerOf = (n) => {
    const more = view.souls.length - n, base = { ok: true, home: `${home} | ${one}short lines: \`cast --json\` has all`, souls: [], ...(more ? { more: `${more} more Souls: cast --json` } : {}) };
    // each line's own quotes and comma; a quote in a name or a wish is two characters in JSON, hence the loop
    let most = Math.min(LINE_MOST, Math.floor((ANSWER_MOST - size(base)) / n) - 3);
    if (n > 1 && most < SHORT_LEAST) return null;
    for (;; most--) {
      const a = { ...base, souls: view.souls.slice(0, n).map((s) => lineOf(s, now, homeClient, { most, short: true, named: single(s), world: !one })) };
      if (size(a) <= ANSWER_MOST) return a;
    }
  };
  let n = view.souls.length, a = answerOf(n);
  while (!a) a = answerOf(--n);
  return a;
}

/** `cast [--json]`. `souls` are the home's Souls (commands.mjs listSouls). `Mira cast`, `Mira,Bo cast`: those alone, arriving
 *  as `--soul <id>,<id>` (soulsimulation#9535). */
export async function castCommand(home, args, { souls, ...rest }) {
  const usage = { ok: false, code: 'cast-usage', detail: 'cast [--json] | <name>,<name> cast [--json]' }, k = args.indexOf('--soul');
  if (k >= 0) {
    const named = args[k + 1] ?? '', one = (w) => souls.filter((s) => s.id === w || s.name?.toLowerCase() === w.toLowerCase());
    const found = one(named).length === 1 ? [one(named)] : named.split(',').map(one);
    if (!found.every((f) => f.length === 1)) return { ok: false, code: 'no-such-soul', detail: 'choose Souls from list' };
    args = [...args.slice(0, k), ...args.slice(k + 2)];
    souls = souls.filter((s) => found.some(([f]) => f.id === s.id));
  }
  if (args.length > 1 || (args.length === 1 && args[0] !== '--json')) return usage;
  const now = rest.now ?? Date.now(), view = await castView({ home, souls, ...rest, now });
  return args[0] === '--json' ? view : castLines(view, now, readJson(join(home, 'config.json')).client ?? null);
}
