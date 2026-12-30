// What the thin command waits for once a request is sent (part of the thin command, souls.mjs, moved here by #6098):
// an act's end (`act --wait`), `listen`, and a carry's next step.

import { createHash } from 'node:crypto';
import { clearNext, nextStep, wordsAsSent } from '../carry/carry.mjs';
import { UNANSWERED } from '../daemon/act-asks.mjs';
import { STREAM_FATAL } from '../daemon/stream-lines.mjs';
import { QUIT, QUIT_SAID } from './quit-mark.mjs';
import { askOf, refusedBy } from '../soul/clean.mjs';

/** How long a command waits for its daemon's answer before it says daemon-not-answering: on a busy machine a daemon
 *  answered after 9 to 25 s (first day, 26 Nov), which had read as every command failing. */
export const DAEMON_PATIENCE_MS = 30_000;
/** D1: how long `act --wait` waits for a receipt's final phase before it says the act is still running. */
export const ACT_WAIT_MS = 60_000;
/** 0.135: an act that declares how long it lasts (`act dance for=<seconds>`) is waited for that long and this much more. */
export const ACT_WAIT_MARGIN_MS = 15_000;
/** The most a repeated move goes on, s (`skills::form_runner::FOR_MOST_S`): an act that asks for it is held. */
export const FOR_MOST_S = 3600;
/** The longest `act --wait` waits, however long the act: past it, the answer says when the act ends and returns. */
export const ACT_WAIT_LONGEST_MS = 300_000;
/** soulsimulation/soul#200: the longest a walk still getting nearer is followed past its window. A command tool gives a
 *  command two minutes by default (Claude Code's Bash, the playtest seats); an answer after that is never read, so the
 *  wait ends well inside it, not arrived, with the receipt to wait on again. */
export const FOLLOW_LONGEST_MS = 100_000;
/** souls#7289: an act still getting there (its body nearer its target, or moving where the target has no distance) is
 *  followed past its wait until it ends, or until this long passes with no progress. */
export const STALL_MS = 30_000;
/** soulsimulation/soulsimulation#4932: how near its place an act that ends once this Soul sits is waited for although a
 *  listener is open: some 20 s of walking. From farther off it answers at once, and says that the Soul is not in it yet. */
export const SEAT_NEAR_M = 25;
/** soulsimulation/soulsimulation#9559: how long a leave the world keeps is waited for before the command answers that it
 *  waits. Most leaves are done within a few seconds, a load put down included; one held up may take as long as somebody
 *  stands in the way. */
export const LEAVE_WAIT_MS = 10_000;
/** How much nearer, or how far moved, metres, counts as progress. */
const STEP_M = 0.5;

/** How long `act --wait` waits for `req`: ACT_WAIT_MS, or an act's declared `for=<seconds>` and a margin when longer,
 *  at most ACT_WAIT_LONGEST_MS. */
export function actWaitMs(req) {
  const declared = (req?.acts ?? []).map((a) => /^for=(\d+)$/.exec(String(a))?.[1]).find((n) => n !== undefined);
  return declared === undefined ? ACT_WAIT_MS : Math.min(ACT_WAIT_LONGEST_MS, Math.max(ACT_WAIT_MS, Number(declared) * 1000 + ACT_WAIT_MARGIN_MS));
}

/** souls#6710: how long a step of `join` (a walk to its place, a role's enter form, the leave's exit form) is waited
 *  for: the longest wait, not ACT_WAIT_MS. A role's link is written when its enter form ends, so an enter form still
 *  walking at 60 s had not joined, and the Soul's `leave` then rightly found no place held. */
export const joinStepMs = (req, step) => (req?.op === 'join' ? Math.max(actWaitMs(step), ACT_WAIT_LONGEST_MS) : actWaitMs(step));

/** Whether a command's wait ends when a new message from the owner comes (the act goes on; the answer says so): an
 *  act, a look, and a `carry grip` (this Soul's own walk to a thing's side, and each walk on after it,
 *  soulsimulation/soulsimulation#8997), so the owner is heard while this Soul walks. A crew's steps wait to their end. */
export const waitsOnMail = (req) => ['act', 'look-set'].includes(req?.op) || (req?.op === 'carry' && req.do === 'grip' && !req.plan);

/** souls#6441: an act the world expects to take longer than this, s, answers at once when a listener is attached; its
 *  end comes to that listener as an `act-end` line. About four model steps: a shorter act is cheaper to wait for. */
export const EARLY_OVER_S = 20;

/** An answer that ends an intent: anything but `accepted` (in progress, intents.md rule 8). */
const ENDED = (a) => a !== undefined && a.answer !== 'accepted';

/** `r`, the last read, with what the act's first answer told of what its client did by itself: that is told only once,
 *  and one command prints one `changed`. */
function withTold(sent, r) {
  const first = sent.changed ?? {}, told = {};
  for (const k of ['reflexes', 'habits']) if (first[k]?.length) told[k] = [...first[k], ...(r.changed?.[k] ?? [])];
  return Object.keys(told).length ? { ...r, changed: { ...(r.changed ?? {}), ...told } } : r;
}

/**
 * D1: the act's answer, once its receipt has its final phase: `done` (a receipt), `refused` with the reason, or a
 * joint move's `resolved` with its outcome. Still going after `ms`, the answer says so and how to check. An act not
 * sent (refused here) is returned as it is. `ask` is the daemon's; the receipt op reads the answers it already holds.
 * #5670: an owner's message that arrives while the act runs ends the wait at once, the act still running, so the
 * agent can change its mind (`mail: false`, a step of a command of several steps, waits to its end as before).
 * souls#6441 (`early`: a plain act that declares no `for=`): one the world expects to take more than EARLY_OVER_S while
 * a listener (`stream` or `next`) is attached answers at once, running, with when it ends (one the world gives no length
 * for, once it has gone on that long); the daemon then prints its
 * end to that listener as an `act-end` line (`for: null`). A daemon that does not know the mark (an older client's) is
 * waited on as before. soulsimulation/soulsimulation#4932: not an act that is over once this Soul sits (`places`, the
 * daemon's: a car's `board`): the world gives it no length, only a limit, and "running" was read as "in it", so a car
 * drove off without its riders. It is waited for to its end, some seconds, unless its place is over SEAT_NEAR_M off;
 * an answer that leaves it running has `seated: false` and says first that this Soul is not in it yet.
 * souls#7174 (`line`, unless false): any act this answer leaves running ends as an act-end line.
 * soulsimulation/soulsimulation#8853 (`waits`, `join`'s sit): a sit the world holds while a body stands still in its way
 * answers at once, running, with the world's words (`waits`), so `join` can try another free seat; the sit goes on.
 */
export async function actEnd(ask, sent, { ms = ACT_WAIT_MS, every = 200, mail = true, early = false, waits = false, line: marks = true, now = Date.now, sleep = (t) => new Promise((ok) => setTimeout(ok, t)) } = {}) {
  const prior = sent?.ok === true ? sent.receipt : undefined;
  // souls#7289: `receipt <sequence> --wait` waits on an act already sent, as its own `--wait` would have.
  if (sent?.ok === true && sent.sequence === undefined && Number.isInteger(sent.receipt?.sequence)) sent = { ok: true, sequence: sent.receipt.sequence };
  if (!sent || sent.ok !== true || sent.sequence === undefined) return sent;
  // #8396. A timed-out local read says nothing about an intent already sent.
  // Never submit again or invent an end. Optional details may be missing.
  const read = async (flags) => {
    try {
      return await ask({ op: 'receipt', sequence: sent.sequence, ...flags }, DAEMON_PATIENCE_MS);
    } catch (error) {
      if (error?.code !== 'daemon-not-answering') throw error;
      return null;
    }
  };
  // Crew advice and the list used to find a newly formed crew assume success.
  // Keep the actual submission and its sequence even when the outcome is unknown.
  const completed = sent;
  sent = { ...sent };
  delete sent.next;
  delete sent.before;
  const pending = (last) => ({ ...sent,
    phase: last ? 'running' : 'sent', stillRunning: true,
    detail: `The daemon did not answer. Check this request with \`receipt ${sent.sequence} --wait\` to see whether it finished.` });
  const until = now() + ms;
  // souls#7289: the daemon says, while the act goes, where the body is (`at_m`) and how near its target (`near_m`). An
  // act that has made progress (nearer by STEP_M, or moved that far where no distance is known) is waited for past
  // `ms` while it keeps making it; one that made none in STALL_MS answers that it has not arrived.
  const started = now();
  let best = Infinity, near = null, mark = null, gained = started, moving = false;
  // An activity whose moves keep up longer than this wait (`lasts_s`, the daemon's: a dance held until the next act,
  // an hour at most, or a long `for=`) is said once the world has it under way, with when the world ends it at the
  // latest. Any other act (a walk, a sit, whose deadline may be long) is waited for as before.
  const outlastsWait = sent.lasts_s !== undefined && sent.lasts_s * 1000 + ACT_WAIT_MARGIN_MS > ms;
  // #5670: the open messages at the first read (the daemon lists them on a quiet read and takes none: `pending` and
  // `listen` still have them). One open then, or one this act serves (`--for`), never ends the wait, unless the daemon
  // says it was given it after the act was sent (`since_act`: it came before the first read).
  let open = null;
  let observed = prior?.sequence === sent.sequence ? prior.answers?.at(-1) : undefined;
  for (;;) {
    const polled = await read({ quiet: true });
    if (polled === null && !ENDED(observed)) return pending(observed);
    if (polled?.ok === false && !ENDED(observed)) return { ...polled, sequence: sent.sequence, receiptUnavailable: true };
    const last = polled?.ok ? polled.receipt.answers.at(-1) : observed;
    if (last) observed = last;
    const listed = mail && Array.isArray(polled?.mail) ? polled.mail : null;
    const message = listed ? listed.find((m) => !m.serving && (m.since_act === true || (open && !open.has(m.id)))) : undefined;
    if (listed && !open) open = new Set(listed.map((m) => m.id));
    // souls#6621: the time left is the world's expected end where it says one (a walk); soulsimulation/soulsimulation
    // #8261: else the length the act's form repeats for (`lasts_s`), never past the deadline. The deadline alone is a
    // limit (a sit's 30 minutes), not its length: an answer gives it only as the latest it ends.
    const secondsTo = (by) => Math.max(0, Math.round((Date.parse(by) - Date.now()) / 1000));
    const limit_s = last?.ends_by ? secondsTo(last.ends_by) : last?.left_s;
    const own_s = last?.expected_by ? secondsTo(last.expected_by) : sent.lasts_s !== undefined ? Math.min(sent.lasts_s, limit_s ?? Infinity) : undefined;
    const sits = Boolean(polled?.places) && own_s === undefined, notIn = sits ? { seated: false } : {};
    // A limit is no length: an act the world gives none for (a take, a put) is most often done in seconds, so it is
    // waited for that long first, and only one still going then is left to the listener. Answered at once, each such act
    // was a turn of its own. A sit goes by how far its place is (#4932, above).
    const long = own_s !== undefined ? own_s > EARLY_OVER_S : limit_s > EARLY_OVER_S && (sits ? polled.near_m > SEAT_NEAR_M : now() - started >= EARLY_OVER_S * 1000);
    if (early && last?.answer === 'accepted' && long && polled.listener === true) {
      early = false;   // asked once: refused (an older daemon) or ended meanwhile, the wait goes on as before
      const marked = await ask({ op: 'act-end-line', sequence: sent.sequence }, DAEMON_PATIENCE_MS).catch(() => null);
      if (marked?.ok === true && !marked.ended) {
        const end = `your listener gets its end as an act-end line (sequence ${sent.sequence}); tell your owner, end the turn, or \`stop ${sent.sequence}\``;
        return { ...sent, phase: 'running', stillRunning: true, ...notIn, ...(last.ends_by ? { ends_by: last.ends_by } : {}),
          ...(last.expected_by ? { expected_by: last.expected_by } : {}), ...(own_s !== undefined ? { left_s: own_s } : { limit_s }), end: 'comes as an act-end line',
          detail: own_s !== undefined ? `on its way, about ${own_s} s left: ${end}`
            : sits ? `you are not in it yet: on your way to it, ${polled.near_m} m from it: ${end}`
            : `under way; the world gives no length for it, only that it ends by ${last.ends_by ?? `${limit_s} s from now`} at the latest: ${end}` };
      }
      if (marked?.ended) continue;   // it ended before the mark: the next read answers with its end
      if (marked?.ok !== true) marks = false;   // an older daemon: no mark asked again
    }
    if (waits && last?.answer === 'accepted' && polled?.receipt?.way_waits) {
      return { ...sent, phase: 'running', stillRunning: true, waits: polled.receipt.way_waits,
        detail: `held: ${polled.receipt.way_waits}; your next act replaces it, or \`receipt ${sent.sequence} --wait\` waits on it` };
    }
    if (last?.answer === 'accepted') {
      const n = polled.near_m, at = polled.at_m;
      const nearer = typeof n === 'number' && n <= best - STEP_M, moved = typeof n !== 'number' && Array.isArray(at) && (!mark || Math.hypot(at[0] - mark[0], at[1] - mark[1]) >= STEP_M);
      // Progress is measured from where the last progress was: nearer than then, or moved from there.
      if (nearer || moved) { if (best !== Infinity || mark) moving = true; gained = now(); }
      if (nearer) best = n;
      if (typeof n === 'number') near = n;
      if (moved) mark = at;
    }
    const stalled = moving && now() - gained >= STALL_MS;
    const outlasts = outlastsWait && last?.answer === 'accepted';
    // Within its window an act is waited for as before; past it, while it makes progress, at most FOLLOW_LONGEST_MS.
    // soulsimulation/soulsimulation#9559: a leave the world keeps is not waited for longer; `receipt <n> --wait` still is
    const kept = !prior && last?.answer === 'accepted' && polled?.receipt?.leave_waits && now() >= started + LEAVE_WAIT_MS;
    // #851: neither done nor refused, and only the world can say: never waited on in silence, and never sent again on a guess
    const unknown = !ENDED(last) && polled?.receipt?.not_known;
    const over = unknown || (now() >= until && (!moving || stalled || now() >= started + Math.max(ms, FOLLOW_LONGEST_MS))) || outlasts || kept;
    // got up, and the world still takes it to where it will stand: the rise is over there, not before
    const lands = polled?.receipt?.carried === true && now() < until;
    if ((ENDED(last) && !lands) || over || message) {
      // The last read closes the answer as any command does: the copy's version and what changed since the act.
      const details = polled?.ok === false || polled === null ? null : await read({ part: true });
      if (details?.ok === false && !ENDED(last)) return { ...details, sequence: sent.sequence, receiptUnavailable: true };
      if (details === null && !ENDED(last)) return pending(observed);
      // Only the receipt belongs in the fallback. A quiet poll can also list private mail.
      const r = withTold(sent, details?.ok ? details : { ok: true, receipt: polled?.receipt ?? prior });
      const end = r?.ok ? r.receipt.answers.at(-1) : last;
      // souls#7174: an act this answer leaves running (a message came, it outlasts the wait, the wait ran out) ends as
      // an `act-end` line to the listener, as one sent without --wait; one that ended meanwhile is read again.
      let line = {};
      if (marks && !ENDED(end)) {
        const marked = await ask({ op: 'act-end-line', sequence: sent.sequence }, DAEMON_PATIENCE_MS).catch(() => null);
        if (marked?.ended) continue;
        if (marked?.ok === true) line = { end: 'comes as an act-end line' };
      }
      if (ENDED(end)) {
        const phase = end.answer === 'receipt' ? 'done' : end.answer;
        const ok = !['refused', 'unread', 'not-known'].includes(phase);
        return { ...(ok ? completed : sent), ...r, ok, phase, ...(end.reason ? { reason: end.reason } : {}),
          ...(ok ? {} : { code: end.reason ?? phase }),
          // The world's own words for why (`together.too-far`: how far apart, how far its move reaches).
          // K49: none or one bare word, the client's own help for the same act (the daemon's `formHelp`)
          ...(!ok && (r?.receipt?.detail ?? end.detail) ? { detail: r?.receipt?.detail ?? end.detail } : {}),
          // D7: which of the ranked targets holds the body now (a seat a fallback took), when one does.
          ...(r?.receipt?.held ? { held: r.receipt.held } : {}),
          // 0.133: a walk's end, how far from its target it stood, metres
          ...(r?.receipt?.away_m != null ? { away_m: r.receipt.away_m } : {}),
          // a walk to a thing with an area (a lawn): on it, or beside it and how far from its edge
          ...(phase === 'done' && r?.receipt?.stands ? { stands: r.receipt.stands } : {}),
          // where a done walk left this Soul: the point, its height, the room
          ...(phase === 'done' && r?.receipt?.here ? { here: r.receipt.here } : {}),
          // A2-4: done as near as the crowd allows, the other body nearest its point
          ...(r?.receipt?.held_off_by ? { held_off_by: r.receipt.held_off_by } : {}),
          // #5063: a look or a point at a thing seen beyond its reach, made from afar: the world's words for it
          ...(r?.receipt?.from_afar ? { from_afar: r.receipt.from_afar } : {}),
          // #5152 follow-up: a sit by kind from the open ground: the seat taken, the place that holds it, how far it was
          ...(r?.receipt?.sat_in ? { sat_in: r.receipt.sat_in } : {}),
          // a thing set down on a top: where on it, from the copy
          ...(r?.receipt?.rests ? { rests: r.receipt.rests } : {}),
          // an act that moves an amount: what each of the two things holds now, from the copy
          ...(r?.receipt?.amounts ? { amounts: r.receipt.amounts } : {}),
          // what a done act left the thing it acted on in, as `inspect` would say next
          ...(phase === 'done' && r?.receipt?.state ? { state: r.receipt.state } : {}),
          // First-day round 4: aboard a balloon, when it takes off (done) or when this Soul can get off (refused).
          ...(r?.receipt?.aboard ? { aboard: r.receipt.aboard } : {}),
          // soulsimulation/soulsimulation#10182: got off a bus: where it stands now, and that the bus goes on
          ...(r?.receipt?.off ? { off: r.receipt.off } : {}),
          // got up, and not standing where the world takes it yet (this wait ran out)
          ...(r?.receipt?.landing ? { landing: r.receipt.landing } : {}),
          // #5946: a walk to a place, whether this Soul is in it now
          ...(typeof r?.receipt?.in_place === 'boolean' ? { in_place: r.receipt.in_place } : {}),
          // R1b: refused, one offer of the same thing that would work instead; #5946: not in a raised place, its way up.
          ...((phase === 'refused' || r?.receipt?.in_place === false) && r?.receipt?.try ? { try: r.receipt.try } : {}),
          // A walk that could not get there: what it waited for, as the world's ladder named it (daemon stuck.mjs);
          // #5946: or why a raised place has no way up on foot.
          ...((phase === 'refused' || r?.receipt?.in_place === false) && r?.receipt?.why ? { why: r.receipt.why } : {}),
          // souls#6442: refused, and nothing this Soul can do changes it (`why` says who can)
          ...(phase === 'refused' && r?.receipt?.stop === true ? { stop: true } : {}),
          // soul#424: refused, where to stand to ask again, as the world's fact (field 9)
          ...(phase === 'refused' && (r?.receipt?.stand ?? end.stand) ? { stand: r?.receipt?.stand ?? end.stand } : {}) };
      }
      if (unknown) return { ...sent, ...(r?.ok ? r : {}), ok: false, phase: 'not-known', code: UNANSWERED, ...line, detail: unknown, try: { command: `receipt ${sent.sequence}` } };
      if (message) {
        return { ...sent, ...(r?.ok ? r : {}), phase: 'running', stillRunning: true, ...notIn, ...line, message: { id: message.id, text: String(message.text), at: message.at },
          detail: `${sits ? 'you are not in it yet: ' : ''}a new message from your owner came while this act runs: the act goes on unless your next act replaces it or \`stop ${sent.sequence}\` ends it; serve the message with \`act <act> --for ${message.id}\`` };
      }
      if (outlasts) {
        const held = sent.lasts_s >= FOR_MOST_S;
        return { ...sent, ...(r?.ok ? r : {}), phase: 'running', stillRunning: true, ...line, ...(last.ends_by ? { ends_by: last.ends_by } : {}),
          detail: `running: ${held ? 'it goes on until your next act' : `it goes on ${sent.lasts_s} s, or until your next act`} or \`stop ${sent.sequence}\`${last.ends_by ? `; the world ends it by ${last.ends_by} at the latest` : ''}` };
      }
      if (kept) {
        const { why, next } = r?.receipt?.leave_waits ?? polled.receipt.leave_waits;
        return { ...sent, ...(r?.ok ? r : {}), phase: 'running', stillRunning: true, ...line,
          detail: `you are still in it: your leave ${why ? `waits: ${why}` : 'is under way, not done yet'}. It goes through by itself, so don't ask again${next ? `; to clear the way: ${next}` : ''}. ${line.end ? 'You hear that it is done as an act-end line, or with' : 'To hear that it is done:'} \`receipt ${sent.sequence} --wait\`` };
      }
      // souls#7289: an act left running is not done, and the answer says so plainly: an agent read "still running" as done.
      const again = `wait on it again with \`receipt ${sent.sequence} --wait\`, or \`stop ${sent.sequence}\` to end it`;
      return { ...sent, ...(r?.ok ? r : {}), phase: end ? 'running' : 'sent', stillRunning: true, ...notIn, ...line, ...(moving ? { arrived: false } : {}),
        detail: moving ? `${sits ? 'you are not in it yet' : 'not arrived yet'}: don't report this done. ${stalled ? `It got no nearer in the last ${Math.round(STALL_MS / 1000)} s` : `Still on its way after ${Math.round((now() - started) / 1000)} s`}${near !== null ? ` (${near} m from it)` : ''}; ${again}`
          : `${sits ? 'you are not in it yet: ' : ''}still running after ${Math.round(ms / 1000)} s, not done yet: don't report this done; ${again}` };
    }
    await sleep(every);
  }
}

/**
 * soulsimulation/soulsimulation#8826: the `--key` of a later step of a command sent with key `key`: one of its own, since
 * the daemon answers a key it knows with that key's first answer and sends nothing, and the same each time, so the whole
 * command given again with its key sends no step twice. Nothing for a command with no key.
 */
const stepKey = (key, step) => (key === undefined ? {} : { key: `${step}.${createHash('sha256').update(String(key)).digest('hex').slice(0, 40)}` });

/**
 * First day (28 Nov): an act sent with `--wait` while this Soul sits or lies is refused `resource-held`, and the daemon's
 * own hint says to rise first (`try: {act: '<ns>:rise', then, from}`). The client follows that hint once, in the same
 * call: rise, wait for it to be done, send the same act again, and answer with that second act's end and
 * `rose: {from, sequence}`. A rise that is refused (aboard a balloon away from its stop) is the answer, as before; any
 * other refusal is returned unchanged. Never more than one rise. `end` waits for an act's end (actEnd).
 * An act the daemon's own check knows would be refused so (`rise-first`, not sent: the copy shows the body seated, the
 * act a walk or a sit elsewhere) rises first the same way, so its first send is never refused for it.
 * With a `--key`, an act the world refused has used its key: the rise and the act sent again have theirs (`stepKey`).
 */
export async function riseFirst(ask, req, answer, { ms = ACT_WAIT_MS, mail = true, end = actEnd } = {}) {
  const hint = answer?.try;
  // Refused by the world, or not sent: the daemon's copy shows it seated and its check would refuse the act (`rise-first`).
  const held = (answer?.phase === 'refused' && answer.reason === 'resource-held') || (answer?.code === 'rise-first' && answer.sent === false);
  if (!held || !/^[^\s:]+:rise$/.test(String(hint?.act ?? '')) || !hint.then) return answer;
  // #5670: the rise waits to its end whatever arrives, so the act asked is always sent; that act's wait may end early.
  const own = (step) => (answer.phase === 'refused' ? stepKey(req.key, step) : {});
  const rose = await end(ask, await ask({ op: 'act', acts: [hint.act], part: true, ...own('rise') }, DAEMON_PATIENCE_MS), { ms: ACT_WAIT_MS, mail: false });
  if (rose?.phase !== 'done') return rose;
  const again = await end(ask, await ask({ ...req, rise: undefined, part: true, ...own('risen') }, DAEMON_PATIENCE_MS), { ms, mail });
  return again && typeof again === 'object' ? { ...again, rose: { from: hint.from ?? null, sequence: rose.sequence } } : again;
}

/**
 * soulsimulation/soulsimulation#8826: a set-down waited for and refused because the place is past the body's reach: the
 * walk the refusal offers (`putTry`, to the thing or place named), then the same set-down, each once. Refused again,
 * the answer is that refusal: its words name the spot to stand at, for the Soul to read, and no walk is offered again.
 * A walk that did not end there puts nothing down: the first refusal stands, with how the walk ended. Seated, the Soul
 * rises for the walk first, as for any act waited for (`riseFirst`; `rose`). With a `--key`, the walk and the second
 * set-down have keys of their own, so the whole command given again walks no more and puts nothing down again.
 */
export async function putNear(ask, req, answer, { end = actEnd } = {}) {
  const hint = answer?.try;
  if (answer?.phase !== 'refused' || answer.reason !== 'out-of-reach' || !hint?.then || !/^walk:/.test(String(hint.act ?? ''))) return answer;
  const walk = { op: 'act', acts: [hint.act], part: true, ...stepKey(req.key, 'walk') }, o = { ms: ACT_WAIT_LONGEST_MS, mail: false };
  const first = await end(ask, await ask({ ...walk, rise: true }, DAEMON_PATIENCE_MS), o), went = await riseFirst(ask, walk, first, { ...o, end });
  // Another answer than the walk's, with no `rose`: the rise was refused, so there was no walk to name
  const rose = went?.rose ? { rose: went.rose } : {}, sequence = went === first || went?.rose ? { sequence: went?.sequence } : {};
  const walked = { to: hint.act.slice('walk:'.length), ...sequence };
  if (went?.phase !== 'done') return { ...answer, ...rose, walked: { ...walked, arrived: false, ...(went?.reason ?? went?.code ? { reason: went.reason ?? went.code } : {}) } };
  const again = await end(ask, await ask({ ...req, part: true, ...stepKey(req.key, 'put') }, DAEMON_PATIENCE_MS), { ms: ACT_WAIT_MS });
  if (!again || typeof again !== 'object') return again;
  if (again.reason === 'out-of-reach') { delete again.try; delete again.receipt?.try; }
  return { ...again, ...rose, walked };
}

/** soul#424: the longest a rider waits here for its seat's stop before asking again: a command tool reads no answer
 *  after two minutes (FOLLOW_LONGEST_MS's reason). Longer, the answer says when, and the Soul asks again itself. */
export const STOP_WAIT_MOST_S = 90;

/** soul#424: how often a rider waiting for its stop looks for what ends the wait (an owner's message, a newer act). */
const STOP_LOOK_MS = 1000;
/** A wait that `signal` ends early. */
const pause = (t, signal) => new Promise((ok) => {
  if (signal?.aborted) { ok(); return; }
  const h = setTimeout(ok, t);
  signal?.addEventListener('abort', () => { clearTimeout(h); ok(); }, { once: true });
});

/**
 * soul#424 (soulsimulation/soulsimulation#8833): an act or a set-down waited for and refused with a place to stand as a
 * fact (`stand`, the answer's field 9): the walk there, to its node with its point as the world gave it, then, when
 * the world says to (`again`), the same act once more. A rider's place (`carried`) is no walk target: its seat
 * carries it there, so it waits for that stop (`stop_in_s`, from the copy) and then asks again; never a walk. The
 * human stays in charge of that wait: a cancelled call (`signal`), an owner's message, a newer act of this Soul's, or
 * the Soul off that seat ends it, and nothing is asked again. One retry per refusal: the second answer is returned as
 * it is, with no place and no offer to follow. A walk that did not get there (FOLLOW_LONGEST_MS at most, inside a
 * command's two minutes) asks nothing again: the refusal stands, with how the walk ended. An answer with no place is
 * returned unchanged (a world, or a kit, older than the field). With a `--key`, each step has its own (`stepKey`).
 */
export async function standThere(ask, req, answer, { end = actEnd, signal = null, sleep = pause, now = Date.now, every = STOP_LOOK_MS } = {}) {
  const s = answer?.stand;
  if (answer?.phase !== 'refused' || !s || typeof s.on !== 'string' || !Array.isArray(s.at)) return answer;
  // No offer to follow (the place is the step), and the second answer is the last: no place either
  const bare = (a) => { delete a.try; delete a.receipt?.try; return a; };
  const once = (a) => { delete a.stand; delete a.receipt?.stand; return bare(a); };
  const again = async (more) => {
    const second = await end(ask, await ask({ ...req, part: true, ...stepKey(req.key, 'stood') }, DAEMON_PATIENCE_MS), { ms: actWaitMs(req) });
    return second && typeof second === 'object' ? { ...once(second), ...more } : second;
  };
  if (s.carried) {
    const n = s.stop_in_s;
    if (!s.again || typeof n !== 'number' || n > STOP_WAIT_MOST_S) {
      return { ...bare({ ...answer }), next: `your seat carries you to ${s.on}'s next stop${typeof n === 'number' ? `, in about ${n} s` : ''}: stay seated, then ask again there; don't walk` };
    }
    const stopped = await stopWait(ask, answer.sequence, s, { ms: n * 1000 + 1000, signal, sleep, now, every });
    const waited = { for_s: n + 1, on: s.on };
    if (!stopped) return again({ waited });
    return { ...bare({ ...answer }), waited: { ...waited, ended: stopped.why }, ...(stopped.message ? { message: stopped.message } : {}), next: STOP_ENDED[stopped.why](stopped) };
  }
  const walk = { op: 'act', acts: [s.on], params: { 1: s.at }, part: true, ...stepKey(req.key, 'stand') }, o = { ms: FOLLOW_LONGEST_MS, mail: false };
  const first = await end(ask, await ask({ ...walk, rise: true }, DAEMON_PATIENCE_MS), o), went = await riseFirst(ask, walk, first, { ...o, end });
  const rose = went?.rose ? { rose: went.rose } : {}, sequence = went === first || went?.rose ? { sequence: went?.sequence } : {};
  const walked = { to: s.on, at: s.at, ...sequence };
  if (went?.phase !== 'done') return { ...bare({ ...answer }), ...rose, walked: { ...walked, arrived: false, ...(went?.reason ?? went?.code ? { reason: went.reason ?? went.code } : {}) } };
  // Standing there is the whole step: the walk is made, and the act is not asked again
  if (!s.again) return { ...once({ ...answer }), ...rose, walked: { ...walked, arrived: true }, next: 'this Soul now stands where the world named; the act was not asked again (the world asks only the standing there): look, then act' };
  return again({ ...rose, walked });
}

/** soul#424: why a rider's wait for its stop ended before it, in words: nothing was asked again. */
const STOP_ENDED = {
  cancelled: () => 'the call was cancelled while waiting for the stop: nothing was asked again',
  message: (e) => `a new message from your owner came while waiting for the stop: nothing was asked again; serve it with \`act <act> --for ${e.message.id}\``,
  replaced: (e) => `a newer act (${e.by}) was sent while waiting for the stop: nothing was asked again`,
  left: () => 'this Soul is off that seat now: nothing was asked again',
};

/**
 * soul#424: a rider's wait of `ms` for its seat's stop, refused act `sequence` with place `s`: null once it has
 * waited, or what ended it first, `{why}`: the call cancelled (`signal`), an owner's message (as `actEnd` counts one: new
 * since the act, or not open at the first look), a newer act of this Soul's (the daemon's newest receipt), or the Soul
 * off the seat (`stand.aboard` false on the receipt).
 */
async function stopWait(ask, sequence, s, { ms, signal, sleep, now, every }) {
  const until = now() + ms;
  let open = null;
  for (;;) {
    if (signal?.aborted) return { why: 'cancelled' };
    const p = await ask({ op: 'receipt', quiet: true }, DAEMON_PATIENCE_MS).catch(() => null);
    if (signal?.aborted) return { why: 'cancelled' };
    if (p?.ok) {
      if (p.receipt?.sequence !== sequence) return { why: 'replaced', by: p.receipt?.sequence ?? null };
      if (p.receipt?.stand?.aboard === false) return { why: 'left' };
      const listed = Array.isArray(p.mail) ? p.mail : [];
      const m = listed.find((x) => !x.serving && (x.since_act === true || (open && !open.has(x.id))));
      if (m) return { why: 'message', message: { id: m.id, text: String(m.text), at: m.at } };
      open ??= new Set(listed.map((x) => x.id));
    }
    const left = until - now();
    if (left <= 0) return null;
    await sleep(Math.min(every, left), signal);
  }
}

/**
 * An act or a set-down waited for, after its answer: refused with a place to stand as a fact, `standThere`; a set-down
 * refused with none (an older world), the walk to what it named (`putNear`); else the answer as it is. The one path the
 * command line and the tool server's door both take (soul#424).
 */
export async function reachAgain(ask, req, answer, o = {}) {
  if ((req?.op === 'act' || req?.op === 'set-down') && answer?.stand) return standThere(ask, req, answer, o);
  return req?.op === 'set-down' ? putNear(ask, req, answer, o) : answer;
}

/** What an agent does with an owner's message (the skill's "serve each open message in one call"). */
const SERVE = (id) => `act <act> --for ${id}, or ack ${id} "<reply>" --close done|failed`;

/**
 * D2: the owner's messages, one line each: those open now, else the next to arrive; with `follow`, each as it
 * arrives until stopped or the owner quits. A message is printed once. A daemon that crashed is started again by the next
 * ask, and its open messages are read again from the start, so none is missed.
 */
export async function listen(ask, print, { follow = false, seconds = 60, pause = (ms) => new Promise((ok) => setTimeout(ok, ms)) } = {}) {
  const printed = new Set(), failed = new Set();
  let since, daemon;
  for (;;) {
    let got;
    try { got = await ask({ op: 'listen', seconds, ...(since !== undefined ? { since } : {}) }, seconds * 1000 + DAEMON_PATIENCE_MS); } catch (e) { got = refusedBy(e); }
    if (got?.code === QUIT) return print({ ok: true, kind: 'stopped', why: 'quit', say: QUIT_SAID });
    if (got?.ok !== true) {
      if (!follow) return print(got);
      // #5921: a failure is a line, once per code, and a fatal one ends it: a dead Soul never looks like a quiet one.
      const code = String(got?.code ?? 'failed'), fatal = STREAM_FATAL.has(code);
      if (!failed.has(code)) { failed.add(code); print({ ok: false, kind: 'error', code, detail: got?.detail ?? null, ...askOf(got), fatal }); }
      if (fatal) return;
      [since, daemon] = [undefined, undefined];
      await pause(1000);
      continue;
    }
    failed.clear();
    // Another daemon than the last (it was restarted): its cursor means nothing here, so read its open messages.
    const same = daemon === undefined || got.daemon === daemon;
    [since, daemon] = [same ? got.cursor : undefined, got.daemon];
    for (const m of got.mail) {
      if (printed.has(m.id)) continue;
      printed.add(m.id);
      print({ ok: true, kind: 'mail', id: m.id, text: m.text, at: m.at, serve: SERVE(m.id) });
    }
    // R5: a wake the owner's rules fired, one line each (its rule, why, how many times since the last).
    for (const w of got.wakes ?? []) print({ ok: true, kind: 'wake', rule: w.rule, why: w.why, ...(w.invitation ? { invitation: w.invitation, try: w.try } : {}), count: w.count, ...(w.untrusted ? { untrusted: true } : {}) });
    if (!follow && (printed.size || got.wakes?.length || got.timedOut)) return printed.size || got.wakes?.length ? undefined : print({ ok: true, mail: [], timedOut: true });
  }
}

/**
 * A carry step's `next` (the daemon's `nextStep`), made true to how it ended: none for a refused step (its refusal
 * says what to do); for a part seated in a bay, the bay as it stands now (`inspect`'s slots: built, or what is left).
 */
export async function nextOf(ask, req, answer) {
  if (!answer || typeof answer !== 'object') return;
  if (answer.ok !== true || answer.stillRunning) { delete answer.next; const n = await clearNext(req, answer, (r) => ask(r, 15_000)); if (n) answer.next = n;
    // #5377: a take of a part another crew holds can never go through: the one command left is to leave this crew
    if (req.kind === 'part' && req.do === 'take' && answer.code === 'part.held-by-another') { delete answer.try; delete answer.receipt?.try; answer.next = `another crew holds it, so this crew has nothing to carry: leave it, then look: \`carry leave ${req.crew}\``; }
    // #5377: a take refused because the front (the Soul that takes, its crew's leader) stands past its reach: the world
    // names the point to stand at; the walk to its place in the crew can stop at the same spot again
    // soulsimulation/soulsimulation#8122: read from the words as the world sent them, never from the words with names
    const partRefused = req.kind === 'part' && ((req.do === 'take' && answer.code === 'part.grip-out-of-reach') || (req.do === 'put' && (answer.code ?? answer.receipt?.answers?.at(-1)?.reason) === 'site.occupied'));
    const why = partRefused ? await wordsAsSent(answer, (r) => ask(r, 15_000)) : '';
    const reach = req.kind === 'part' && req.do === 'take' && answer.code === 'part.grip-out-of-reach' && /^the front stands .*next: stand at \((-?\d+), (-?\d+)\) mm/.exec(why);
    if (reach) { delete answer.receipt?.try; answer.try = `walk ${Number(reach[1]) / 1000},${Number(reach[2]) / 1000} --wait`; }
    // #5377 (#5528): a put refused because one of this crew's own holders stands where the part goes: the world's next
    // is the crew's walk to its places at the slot, then the put again
    if (req.kind === 'part' && req.do === 'put' && (answer.code ?? answer.receipt?.answers?.at(-1)?.reason) === 'site.occupied' && req.slot && / holds .* would stand where it goes/.test(why) && /next: carry to /.test(why)) {
      delete answer.try; delete answer.receipt?.try; answer.next = `one of this crew stands where it goes: the crew walks to its places at the slot, then seats it: \`carry to ${req.crew} ${req.into} ${req.slot}\``;
    }
    return; }
  if (req.do === 'offer' && answer.crew) answer.next = nextStep({ ...req, crew: answer.crew });
  // A walk that ended while the crew holds nothing: the carry broke off on the way, and the load lies where it was.
  if (req.do === 'to' && req.kind !== 'part') {
    const crew = (await ask({ op: 'carry', do: 'list' }, 15_000).catch(() => null))?.crews?.find((c) => c.id === (answer.crew ?? req.crew));
    if (crew && !crew.holds.length) {
      answer.carry = 'broke off';
      answer.next = 'the crew holds nothing now: the carry broke off and the load was set down on the way (`wait` shows set-down and why; carriers-apart: a carrier fell more than 1 m from its place). Take it again; the front\'s carry to walks the whole crew';
    }
  }
  if (req.kind === 'part' && req.do === 'put' && /^[0-9a-f]{32}-\d+$/.test(String(req.into ?? ''))) {
    const bay = await ask({ op: 'inspect', this: req.into }, 15_000).catch(() => null);
    if (bay?.ok && bay.built) answer.next = nextStep(req, { bay });
  }
}

/** 0.135 C: the crew an offer made, a crew in the copy that was not there before it and that this Soul fronts (two
 *  Souls offering at once each see both new crews), or the only new one: `{crew}`, or a note. */
export async function newCrew(ask, before, { tries = 25, sleep = (t) => new Promise((ok) => setTimeout(ok, t)) } = {}) {
  for (let i = 0; i < tries; i++) {
    let listed;
    try {
      listed = await ask({ op: 'carry', do: 'list' }, DAEMON_PATIENCE_MS);
    } catch (error) {
      if (error?.code !== 'daemon-not-answering') throw error;
      return { crew: null, note: 'The crew list did not answer. Check `carry list` before making another offer.' };
    }
    const fresh = (listed?.crews ?? []).filter((c) => !before.includes(c.id));
    const made = fresh.find((c) => (c.with ?? []).some((m) => m.name === 'you' && m.role === 'front')) ?? (fresh.length === 1 ? fresh[0] : null);
    if (made) return { crew: made.id };
    await sleep(200);
  }
  return { crew: null, note: 'the crew is not in the copy yet: `carry list` names it' };
}
