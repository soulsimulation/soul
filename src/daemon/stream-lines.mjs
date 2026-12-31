// #5921: what `stream` prints, one small JSON object per event. The daemon's own numbered events (`events --since`)
// become lines here; the CLI adds `v`, `soul` and `clientNowUtc`. World words always carry `untrusted: true`.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { achievedOf } from '../stats/trace.mjs';
import { saysName } from '../wake/wake.mjs';
import { NOT_KNOWN } from './act-asks.mjs';
import { buildLine } from './build-waits.mjs';
import { isMemberWait } from '../carry/leave-waits.mjs';
import { isHoldWord } from '../together/members.mjs';
import { valuesText } from '../together/join.mjs';
import { lineLine } from '../together/line.mjs';
import { creatorLine } from './creator-told.mjs';
import { DECIDE } from './errand.mjs';
import { quoted } from '../soul/quoted.mjs';
import { nameSaid } from '../soul/clean.mjs';

/** What a stream watches unless told otherwise; `--all` adds every word heard, activity members, the calendar and who follows (souls#7183). */
export const STREAM_KINDS = ['mail', 'wake', 'invite', 'called', 'act-end', 'daemon', 'update', 'error'];
/** soulsimulation#8823: `creator` is only in `--all`: a default stream (`turns`, all kinds, lines with `try` only) shows
 *  a creator's change to what the Soul uses, and never its news. */
export const STREAM_ALL = [...STREAM_KINDS, 'heard', 'member', 'calendar', 'followed', 'creator'];
/**
 * Codes that end a stream: nothing it can do brings the Soul back by itself (`unknown-op`: a daemon of an older
 * client, which `quit` then any command replaces; `client-blocked`: this computer's rules keep the command from the
 * client, and only the owner changes them).
 */
export const STREAM_FATAL = new Set(['token-refused', 'which-soul', 'not-paired', 'unknown-op', 'client-blocked']);

const OFFERS = new Set(['conversation', 'give', 'carry', 'together']);
const PHASES = ['', 'done', 'refused', 'accepted', 'resolved', 'unread'];

/** What an agent does with an owner's message (the skill's "serve each open message in one call"). */
export const serveOf = (id) => `act <act> --for ${id}, or ack ${id} "<reply>" --close done|failed`;

/**
 * souls#7174: a line that needs the agent's turn carries `try`, the one command to send: the owner's new words (until
 * an act or a plan serves them), its name said or a whisper, an invitation, an act of its own the world refused, a
 * wake, a plan's hand-back. A line with no `try` is news (an act that ended done, the connection): a default `stream`
 * prints only lines that need a turn (`needsTurn`); `--all` or `--kinds` prints the rest too.
 */
const TRY = (t) => ({ try: t });
/** Whether a line needs a turn: it has a command to send, or it is a fatal error or the client's update note. */
export const needsTurn = (l) => l.try !== undefined || (l.kind === 'error' && l.fatal === true) || l.kind === 'update';

/** An owner's message as a line: `serving` when an act already serves it; `about`, what the page had
 *  selected with it (mail-about.mjs); `meant`, what its words name (souls#7175). */
export function mailLine(m, { serving = false, replay = false } = {}) {
  return { kind: 'mail', id: m.id, text: String(m.text), at: m.at, serving, serve: serveOf(m.id), ...(m.about ? { about: m.about } : {}), ...(m.meant?.length ? { meant: m.meant } : {}), ...(serving ? {} : TRY(serveOf(m.id))), ...(replay ? { replay: true } : {}) };
}

/** What a plan's hand-back asks of the agent, by why it stopped. */
const PLAN_TRY = { refused: 'plan go | plan go --skip | plan stop', overdue: 'plan go | plan go --skip | plan stop', unconfirmed: 'plan go | plan go --skip | plan stop',
  wake: 'plan go | plan stop | plan \'<a new step>\'', owner: 'serve the message first; then `plan go` or `plan stop`' };
const planTry = (plan) => PLAN_TRY[plan.what] ?? 'decide what comes next: `plan \'<step>\'`, or end the turn';

/** A wake handed to the owner's reader as a line: its id (stable across restarts), what fired it and why. */
export function wakeLine(w, { replay = false } = {}) {
  return { kind: 'wake', wakeId: w.wakeId ?? null, ...(w.rule ? { rule: w.rule } : {}), ...(w.intentionId && w.intentionId !== w.rule ? { intention: w.intentionId } : {}),
    why: w.why ?? null, count: w.count ?? 1, ...(w.untrusted ? { untrusted: true } : {}), ...(w.dropped ? { dropped: w.dropped } : {}), ...(replay ? { replay: true } : {}), ...(w.again ? { again: true } : {}),
    // K28: a plan's hand-back is a `plan` item with the plan's state; a filter's wake says what it finds now.
    ...(w.plan ? { kind: 'plan', plan: w.plan } : {}), ...(w.filter ? { filter: w.filter } : {}), ...(w.invitation ? { invitation: w.invitation } : {}),
    // souls#7174: a wake is a change the agent asked to hear of; a plan's hand-back says what it asks
    ...TRY(w.plan ? planTry(w.plan) : w.try ?? 'look, then act on why, or end the turn') };
}

/** soulsimulation#6585: what to do about an answer the gateway never took, by what came of it (daemon.mjs `closeLost`). */
const CLOSE_REFUSED_TRY = {
  open: (id) => `ack ${id} "<the same reply>" --close done|failed`,
  reply: (id) => `ack ${id} "<the same reply>"`,
  over: () => 'tell your owner in your report, or end the turn',
  'reply-over': () => 'tell your owner in your report, or end the turn',
};
/** The same in words, for the line's `note` and the event's `say`. */
export function closeRefusedSay(id, what) {
  const lost = `did not reach your owner, whatever its command said: the world was too busy for over a minute.`, send = `Send it again: \`${CLOSE_REFUSED_TRY[what](id)}\``;
  if (what === 'open') return `the end of message ${id} ${lost} The message is open again; what you did for it stands, so only answer it. ${send}`;
  if (what === 'over') return `the end of message ${id} ${lost} Its 15 minutes are over, so your owner was told that no answer came. What you did for it stands: say so in your report.`;
  return `your reply to message ${id} ${lost} ${what === 'reply' ? send : 'It is too late for another: say it in your report.'}`;
}

/**
 * One logged event `e` as a line, or null when no line shows it. `ctx`: `name` (this Soul's given name, for words
 * that call it), `forOf(sequence)` (the message an act of the agent's was sent for, if any), `closed(id)` (the
 * state a message closed with, if it did), `superseded(sequence)` (a newer move or `stop` of this Soul's ended it),
 * `leads(from)` (the speaker leads a thing this Soul holds a role at) and `gathering(from)` (the gathering the speaker
 * shares with this Soul, or null), `newer(sequence)` (the newest act this Soul sent after it, `newerActOf`), `nameOf(ids)`
 * (a body's name, or null for one the copy does not name).
 */
export function lineOf(e, ctx = {}) {
  switch (e.kind) {
    case 'mail': return mailLine(e);
    case 'heard': {
      // the speaker by name beside its id, which a whisper back takes: an id alone does not tell an agent who spoke
      const name = ctx.nameOf?.(e.from) ?? null, said = { from: e.from, ...(name ? { name } : {}), words: e.words, whisper: e.whisper === true, untrusted: true };
      // souls#7976: the lead of a thing this Soul holds a role at (a talk's speaker) speaks to its members
      if (!e.whisper && !saysName(e.words, ctx.name) && !ctx.leads?.(e.from)) {
        // souls#8006: another member of a gathering this Soul is in said it there: it wakes this Soul's listener, the
        // lines of a few seconds together (the queue's GATHERING_WAKE_MS)
        const gathering = ctx.gathering?.(e.from) ?? null;
        return { kind: 'heard', ...said, ...(gathering ? { gathering, ...TRY('said where you are gathered: reply with `say "<reply>"` if you like, or end the turn') } : {}) };
      }
      return { kind: 'called', ...said, ...TRY(e.whisper ? `whisper ${e.from} "<reply>"` : 'say "<reply>"') };
    }
    case 'prayer-answered': return { kind: 'called', from: 'the world\'s creator', words: e.quoted?.answer ?? null, prayer: e.quoted?.prayer ?? null, untrusted: true,
      ...TRY('tell your owner what the creator answered') };
    case 'answer': {
      if (e.answer === 3 || e.sequence == null) return null;
      const id = ctx.forOf?.(e.sequence);
      if (id === undefined) return null;
      const phase = e.reason === NOT_KNOWN ? 'not-known' : PHASES[e.answer] ?? String(e.answer);
      // souls#7174: not achieved, and not ended by the agent's own newer move or `stop` (`superseded`): its course failed
      const failed = !achievedOf(e.answer, e.reason ?? '-') && !ctx.superseded?.(e.sequence);
      const plan = ctx.planAt?.(e.sequence) ?? null; // soulsimulation#10194: the paused plan it leaves to decide on
      const landing = ctx.landing?.(e.sequence) ?? null; // got up, and still on the way to where it will stand
      return markNewer({ kind: 'act-end', sequence: e.sequence, for: id, phase, ...(e.reason ? { reason: e.reason } : {}), closed: ctx.closed?.(id) ?? null,
        ...(landing ? { landing } : {}),
        // soulsimulation/soulsimulation#4932: a drive's end says where this Soul is now, and what it can do there
        ...(e.there ? { at: e.there, ...(e.detail ? { detail: e.detail } : {}) } : {}),
        ...(plan ? { plan } : {}), ...(e.there && !plan && !ctx.superseded?.(e.sequence) ? TRY('`act rise --wait` gets out here; `act drive:<place>` drives on; or stay and end the turn') : failed ? TRY(`receipt ${e.sequence}`) : plan ? TRY(DECIDE) : {}) }, ctx.newer);
    }
    // soulsimulation#6585: a message's close, or the reply after it, that the gateway had no room for in over a minute
    case 'close-refused': return { kind: 'act-end', sequence: null, for: e.id, phase: 'refused', reason: 'mailbox.busy', closed: null,
      note: closeRefusedSay(e.id, e.what), ...TRY(CLOSE_REFUSED_TRY[e.what](e.id)) };
    case 'reconnected': return { kind: 'daemon', what: 'reconnected', gap_ms: e.gap_ms ?? null };
    case 'disconnected': return { kind: 'daemon', what: 'disconnected', ...(e.why ? { why: e.why } : {}), ...(e.why === 'world-archived' ? { detail: e.say } : {}) };
    case 'replaced': return { kind: 'daemon', what: 'replaced', detail: e.detail };
    case 'token-refused': return { kind: 'error', code: 'token-refused', detail: 'the world refused this token: it moved to another device (the owner approved one), or was retired or revoked; `status` says more', fatal: true };
    // soulsimulation/soulsimulation#9535: a notice of this Soul's that did not come up is the end of an act it did not wait
    // for (`calendar add` answers once it is on its way): why, and the command that posts it again
    case 'calendar':
      if (e.what === 'failed' && e.again) return { kind: 'act-end', sequence: e.sequence ?? null, for: null, phase: e.phase, ...(e.reason ? { reason: e.reason } : {}), closed: null, notice: e.title, step: e.step,
        ...TRY(`your notice did not come up (${e.detail}); to post it again: \`${e.again}\``) };
      return { kind: 'calendar', what: e.what, ...(e.item ? { item: e.item } : {}), ...(e.step ? { step: e.step } : {}) };
    // #8450: an event began at the place this Soul stands at, and it holds no place there: its join, each free role by
    // its command and the plain join last, as a word said to it
    case 'event-start': return { kind: 'member', what: 'event-started', activity: e.placeId, place: e.place, event: e.item, ...(e.title !== undefined ? { title: e.title } : {}), untrusted: true,
      // soulsimulation#9215: one on its way to its place by its own join is told so: news, with no command to send
      ...(e.arriving ? { note: `it has begun at ${nameSaid(e.place)}; you are on your way to your place there: your join goes on, send nothing for it` }
        : TRY(`it has begun at ${nameSaid(e.place)} and you are not in it: ${e.roles?.length > 1 ? `by role: ${e.roles.map((r) => `\`${e.join} ${r}\``).join(', ')}; or ` : ''}join it: \`${e.join}\``)) };
    // soulsimulation#10999: an event this Soul is coming to has new words or a new time: its interest stands, and how to drop it
    case 'event-changed': return { kind: 'member', what: 'event-changed', event: e.item, ...(e.title !== undefined ? { title: e.title } : {}), ...(e.was !== undefined ? { was: e.was } : {}), ...(e.by ? { by: e.by } : {}),
      ...(e.time ? Object.fromEntries(['at', 'was_at', 'for_minutes'].filter((k) => e[k] !== undefined).map((k) => [k, e[k]])) : {}), untrusted: true,
      ...TRY(`${e.by ? nameSaid(e.by) : 'its poster'} changed ${e.was !== undefined && e.time ? 'the words and the time' : e.time ? 'the time' : 'the words'} of an event you said you will come to; you are still on it. If it no longer suits you: \`calendar not-coming ${e.item}\``) };
    // soulsimulation/soulsimulation#9143: this Soul's line for a full role: its place (news), and what became of the
    // place when it came free (a turn)
    case 'line': return lineLine(e);
    // soulsimulation/soulsimulation#4932: the car another drives, with this Soul in it, stands: where, and how to get out
    case 'ride-stands': return { kind: 'member', what: 'ride-stands', car: e.car, ...(e.at ? { at: e.at } : {}), ...(e.driver ? { driver: e.driver } : { wheel: 'free' }), untrusted: true,
      ...TRY(`${nameSaid(e.car)} stands${e.at ? ` ${e.at}` : ''}: \`act rise --wait\` to get out here; to ride on, stay in it (send nothing)`) };
    // souls#7183: another body began or stopped following this Soul (`who`), or this Soul's own follow ended (`whom`, `why`).
    // soulsimulation#12136: an end the world made by itself needs a turn (`try`), until this Soul has gone on by itself.
    case 'followed': return { kind: 'followed', what: e.what, ...(e.who ? { who: e.who } : {}), ...(e.whom ? { whom: e.whom } : {}), ...(e.name ? { name: e.name } : {}), ...(e.why ? { why: e.why } : {}), ...(e.note ? { note: e.note } : {}), untrusted: true,
      ...(e.try && !ctx.goneOn?.(e.order) ? { order: e.order, ...TRY(e.try) } : {}) };
    // souls#7174: an activity this Soul is in ended: its turn (the world's `leave`, when it names one)
    // #8306: one whose time is up (`over`): the world lets each holder out, so it leaves by its own turn only while it
    // still holds its place (`ctx.holds`) as the line is handed over; already out, it is an end like any other
    // soulsimulation/soulsimulation#8522: an end the world lets each holder out at itself (`what` ended, `over`) is
    // never this Soul's `leave` (refused `not-joined` once the world has let it out): the line says in words that the
    // event ended, when, and that the world lets this Soul out; only a refused exit (`not-released`) asks for `leave`
    case 'activity': {
      const held = e.over === true ? ctx.holds?.(e.activity) : undefined, out = held === false, what = out ? 'ended' : e.what;
      const leave = e.over === true ? !out && what === 'not-released' : Boolean(e.next);
      const parent = ctx.memberActivity?.(e.activity), name = e.who ? ctx.nameOf?.(e.who) : null; // #10059: `who` is an id (or a list of them)
      const note = e.over === true && what === 'ended' ? overNote(e, held) : null;
      // soulsimulation/soulsimulation#9110: this Soul holds nothing yet of the part its crew holds, and only its own walk mends
      // it: where to stand and the command, as a turn; in an activity the world runs, the world walks it
      const reach = isHoldWord(what) && parent === undefined && !ctx.worldRuns?.(e.activity);
      // A world-run child can finish while its parent keeps working. Its end is news, unless the world gives a command.
      return { kind: 'member', what, activity: e.activity, ...(parent ? { parent_activity: parent } : {}), ...(e.who ? { who: e.who } : {}), ...(name ? { name } : {}), ...(e.why && what === e.what ? { why: e.why } : {}), ...(e.over ? { over: true } : {}),
        ...(e.event ? { event: e.event } : {}), ...(note ? { note } : {}), ...(e.stand_at ? { stand_at: e.stand_at } : {}), ...(what === 'load-waits' || isMemberWait(what) || ((isHoldWord(what) || what === 'gone') && e.note) ? { note: e.note } : {}), untrusted: true,
        ...((reach || what === 'load-waits' || isMemberWait(what)) && e.next ? TRY(e.next) : {}),
        ...((parent === undefined || leave || note) && (what === 'ended' || what === 'expired' || what === 'not-released') ? TRY(leave ? `leave ${e.activity}` : 'tell your owner how it went, or end the turn') : {}) };
    }
    // souls#7976: the lead of a thing this Soul holds a role at began it (a talk's speaker took the lectern) or acted on it
    case 'lead': return { kind: 'member', what: e.what, activity: e.thing, ...(e.name ? { name: e.name } : {}), lead: e.role, ...(e.changed ? { changed: e.changed } : {}), untrusted: true,
      // soulsimulation/soulsimulation#9535: news to a role that is called by its own moves; the change that leaves it none calls it
      ...(e.quiet ? {} : TRY(e.what === 'no-move-left' ? `there is no move left for you there now (\`changed\` says what became of it): \`look ${e.thing}\`, then stay, or go with \`leave ${e.thing}\`` : e.what === 'started' ? `it has begun, stay: \`look\`, then follow it (only to go before its end: \`leave ${e.thing}\`)` : e.what === 'stopped' ? `its ${e.role} let go: \`look\`; to go, \`leave ${e.thing}\`` : `\`look ${e.thing}\` for what it shows now, then follow it, or end the turn`)) };
    // souls#6485, souls#7921: this Soul's turn came at a thing (a card table's, a chess side's): its turn, as a word said to it
    // soulsimulation#9141: or another member's (`turn-passed`): news, with no `try`
    case 'turn': if (e.what === 'turn-passed') return { kind: 'member', what: e.what, activity: e.thing, ...(e.name ? { name: e.name } : {}), ...(e.had ? { had: e.had } : {}), ...(e.has ? { has: e.has } : {}), ...(e.why ? { why: e.why } : {}), ...(e.act ? { act: e.act } : {}), note: e.note, untrusted: true };
      return { kind: 'member', what: 'your-turn', activity: e.thing, ...(e.name ? { name: e.name } : {}), ...(e.role ? { role: e.role } : {}),
      ...(e.yours ? { yours: e.yours } : {}), note: 'your turn', untrusted: true,
      ...TRY(e.yours ? 'your turn: send one of yours now (the commands are in yours)' : `your turn: \`look\`, then send your move at ${e.thing}`) };
    // #8373: a move of this Soul's opened at a thing it holds a role at (the other place taken, its event begun, the
    // state its move needs come): the move's command, as a word said to it
    case 'move': return { kind: 'member', what: 'your-move', activity: e.thing, ...(e.name ? { name: e.name } : {}), moves: e.moves, untrusted: true,
      ...TRY(`your move: \`${e.command}\`${valuesText(e.help)}`) };
    // soulsimulation#10277: a thing this Soul puts into takes no more, in its kind's words, or takes again
    case 'top': return { kind: 'member', what: e.what, activity: e.thing, ...(e.name ? { name: e.name } : {}), note: e.note, untrusted: true,
      ...TRY(e.what === 'takes-again' ? `there is room again: \`${e.command}\`` : e.command ? `it takes no more: \`${e.command}\` makes room` : e.stays ? `it takes no more, and no act there makes room: \`look ${e.thing}\`, then stay, or go with \`leave ${e.thing}\`` : 'it takes no more, and another there makes room: you are told when it does; end the turn') };
    // soulsimulation#11316: a build asks this Soul to make room, with both answers: a turn; and what came of it: news
    case 'asked-aside': return { kind: 'member', what: e.what, activity: e.build, who: e.who, ...(e.until ? { until: e.until } : {}), note: e.say, untrusted: true, ...TRY(e.next) };
    case 'aside-over': return { kind: 'member', what: e.what, ...(e.build ? { activity: e.build } : {}), note: e.say, untrusted: true, ...(e.next ? TRY(e.next) : {}) };
    // #8743: a build this Soul is in waits, and why, or goes on
    case 'build': return buildLine(e);
    // soulsimulation#8823: what a creator changed near this Soul, one line an edit; a turn when it is what it uses
    case 'creator': return creatorLine(e);
    // soulsimulation#8470: a world's restart held this Soul in a place it cannot rise from, or let it out of one
    case 'restarted': return { kind: 'restarted', what: e.what, note: e.note, ...TRY(e.next) };
    // soulsimulation#11528: the world walked this Soul aside in its sleep: news, with no `try`, so it wakes no agent
    case 'moved-asleep': return { kind: 'moved-asleep', note: e.note };
    default:
      if (!OFFERS.has(e.kind)) return null;
      return { kind: 'invite', what: e.what, word: e.touch ?? e.word ?? e.kind, ...(e.does ? { does: e.does } : {}), ...(e.from ? { from: e.from } : {}), ...(e.offer ? { offer: e.offer } : {}),
        ...(e.conversation ? { conversation: e.conversation } : {}), ...(e.thing ? { thing: e.thing } : {}), ...(e.who ? { who: e.who } : {}),
        ...(e.yours ? { yours: e.yours, note: `your end is the ${e.yours.end} of ${nameSaid(e.yours.name)}: once you have accepted, \`carry grip ${e.yours.load} ${e.yours.end}\` walks you there` } : {}),
        ...(e.what === 'offered' || e.what === 'invited' ? { try: tryOf(e) } : {}),
        // souls#7903: two offers of a conversation crossed: the one joined, the one taken back
        ...(e.what === 'crossed' ? { left: e.left, note: e.note } : {}), untrusted: true };
  }
}

/**
 * soulsimulation/soulsimulation#8522: what an end the world lets each holder out at says, in words: the event (`e.event`:
 * `{id, title, ended_at}`, its title a Soul's words) and when it ended, and that the world lets this Soul out of its
 * place at `e.activity`: done (`held` false), or under way (its exit runs as its own; a refused one comes as
 * `not-released`, with its `leave`).
 */
export function overNote(e, held) {
  const ev = e.event, name = ev?.title !== undefined ? `the event ${quoted(ev.title)}` : ev ? 'the event held there' : 'the time of what was held there';
  const out = held === false ? 'you have been let out of your place' : 'the world is letting you out of your place (your own exit, as a leave would)';
  return `${name} ended${ev?.ended_at ? ` at ${ev.ended_at}` : ''}, so it is over for everyone there: ${out} at ${e.activity}; nothing to send to leave`;
}

/**
 * soulsimulation/soulsimulation#8310: the newest act sent after act `sequence`, from this Soul's sent acts
 * (`{sequence, verbs, words?}`; a word said is no act), as `{sequence, act}`: its form as the agent typed it (`stop` for
 * a cancel). Null when none was. The world's answer does not say what ended an act, so this is what the client knows.
 */
export function newerActOf(sent, sequence) {
  let best = null;
  for (const r of sent) if (r.sequence > sequence && !r.words && (!best || r.sequence > best.sequence)) best = r;
  if (!best) return null;
  const verb = String(best.verbs?.[0] ?? '');
  return { sequence: best.sequence, act: verb === 'souls:cancel' ? 'stop' : verb.split(':').at(-1) };
}

/**
 * soulsimulation/soulsimulation#8310: an act's end read after a newer act went (a listener's line read late, or queued
 * before it) says so, so it is not told as what the Soul does now: `newer` and a plain `note`. Never dropped.
 */
export function markNewer(line, newer) {
  if (line?.kind !== 'act-end' || line.newer) return line;
  const n = newer?.(line.sequence);
  return n ? { ...line, newer: n, note: `\`${n.act}\` (${n.sequence}) was sent after this act: the Soul is not doing this now` } : line;
}

/** The answer to an offer, by its kind. */
function tryOf(e) {
  if (e.kind === 'conversation') return `converse accept ${e.conversation} | converse decline ${e.conversation}`;
  if (e.kind === 'carry') return `carry accept ${e.offer} | carry decline ${e.offer}`;
  return `together accept ${e.offer} | together decline ${e.offer}`;
}

/**
 * The owner's answer to live listening, kept in the Soul's folder so a new chat does not ask again (D2): `yes` or
 * `no` (`stream stop` keeps `no`), changed by `listening yes|no`; null before they answered.
 */
export function listeningOf(soulDir) {
  try { const a = JSON.parse(readFileSync(join(soulDir, LISTENING), 'utf8')); return ['yes', 'no'].includes(a?.answer) ? a : null; } catch { return null; }
}
export function setListening(soulDir, answer, now = Date.now()) {
  if (!['yes', 'no'].includes(answer)) return null;
  mkdirSync(soulDir, { recursive: true, mode: 0o700 });
  const a = { answer, at: new Date(now).toISOString() };
  writeFileSync(join(soulDir, LISTENING), JSON.stringify(a) + '\n', { mode: 0o600 });
  return a;
}
const LISTENING = 'listening.json';

/** `--kinds a,b` (or `--all`) as the set a stream prints; an unknown kind is refused by name. */
export function kindsOf(words, all = false) {
  if (all) return { kinds: STREAM_ALL };
  if (words === undefined) return { kinds: STREAM_KINDS };
  const asked = String(words).split(',').map((k) => k.trim()).filter(Boolean);
  const unknown = asked.filter((k) => !STREAM_ALL.includes(k));
  if (!asked.length || unknown.length) return { refused: 'stream-kinds', detail: `--kinds takes some of ${STREAM_ALL.join(',')}${unknown.length ? `, not ${unknown.join(',')}` : ''}` };
  return { kinds: asked };
}
