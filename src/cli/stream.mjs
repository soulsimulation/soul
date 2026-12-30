// #5921: `stream`, the one event stream an agent's harness watches. One JSON line per event, written whole: first
// every open message and unhandled wake (`replay`), then each new one. It holds the owner's presence while it runs
// (D1; `--no-hold` does not), so no away turn runs beside a live chat. A failure is a line, never a silent retry.

import { QUIT, QUIT_SAID } from './quit-mark.mjs';
import { randomUUID } from 'node:crypto';
import { STREAM_FATAL, STREAM_KINDS } from '../daemon/stream-lines.mjs';
import { CHARS_LEAST, cutLine, printed, shownWhole } from './fit.mjs';
import { frontOf, turnsLine } from '../wake/turn.mjs';
import { askOf, refusedBy } from '../soul/clean.mjs';

/** The presence lease a stream holds (the most the daemon takes) and how often it renews it. */
export const HOLD_LEASE_MS = 60_000, HOLD_RENEW_MS = 10_000;
const BACKOFF_MOST_MS = 30_000;

/** `25m`, `90s`, `1h` or bare seconds, as ms: 10 s to 24 h; else null. */
export function durationMs(text) {
  const m = /^(\d{1,6})(s|m|h)?$/.exec(String(text ?? ''));
  if (!m) return null;
  const ms = Number(m[1]) * { s: 1000, m: 60_000, h: 3_600_000 }[m[2] ?? 's'];
  return ms >= 10_000 && ms <= 86_400_000 ? ms : null;
}

/**
 * Runs a stream until it is stopped (`stream stop`, a signal), `next` printed its first batch, or a fatal error.
 * `ask(req, ms)` asks the daemon; `print(line)` writes one line. Resolves the exit code: 0, or 1 after a fatal error.
 * `update()` → `{ update: {from, to} | null, waitMs }`: whether a newer client is served, and when to ask again.
 *
 * souls#6839/#7088: a listener follows its client forward. `moved()` gives the home's client when it is not the one
 * this stream runs (the client installed itself and handed the Soul's process over); it is asked each time the daemon
 * restarts. Then the stream ends without releasing its presence and resolves `{moved: <version>, carry}`: the caller runs the
 * same command on the home's client in this process (souls.mjs), which goes on with `carried` (this stream's id,
 * session, the messages it printed and the versions it told; `carried.moved` is `{from, to}`), so nothing is printed
 * twice and presence is never let go. That stream says the move in one `update` line, once per version.
 */
export async function stream(ask, print, { soul = null, kinds = STREAM_KINDS, turns = false, replay = true, hold = true, next = false, heartbeatMs = null, update = null,
  seconds = 60, patienceMs = 10_000, id = randomUUID(), session = randomUUID(), now = () => new Date(), pause = (ms) => new Promise((ok) => setTimeout(ok, ms)), signal,
  moved = null, carried = null, running = null } = {}) {
  if (carried) ({ id, session } = { id: carried.id ?? id, session: carried.session ?? session });
  const line = ({ kind, n, ...rest }) => print({ v: 1, kind, soul, ...rest, n: n ?? null, clientNowUtc: now().toISOString() });
  const watched = new Set(kinds);
  /** The client versions an `update` line has named in this listener: one line per version. */
  const toldTo = new Set(carried?.toldTo ?? []);
  let held = false, renewing = null, beating = null;
  const claim = async (step) => {
    try { const r = await ask({ op: 'presence', do: step, sessionId: session, leaseMs: HOLD_LEASE_MS }, patienceMs); held = r?.ok === true; return r; }
    catch (e) { held = false; return refusedBy(e); }
  };
  const ended = new Promise((ok) => { if (signal?.aborted) ok(); else signal?.addEventListener('abort', () => ok(), { once: true }); });
  let over = false, stopChecks;
  const quit = new Promise((ok) => { stopChecks = ok; });
  const finish = async (code, printedAll = false) => {
    over = true; stopChecks();
    clearInterval(renewing); clearInterval(beating);
    if (turns && printedAll) await ask({ op: 'told', hand: `stream ${id}`, whole: [] }, patienceMs).catch(() => {}); // soulsimulation#11913: it reads no more, and printed all it had
    if (hold) await ask({ op: 'presence', do: 'release', sessionId: session }, patienceMs).catch(() => {});
    return code;
  };
  if (hold) {
    const first = await claim('claim');
    if (STREAM_FATAL.has(first?.code)) { line({ kind: 'error', code: first.code, detail: first.detail ?? null, ...askOf(first), fatal: true }); return finish(1); }
    if (first?.ok !== true && first?.code !== QUIT) line({ kind: 'error', code: first?.code ?? 'presence', detail: 'presence was not held: away turns may run beside this chat', fatal: false });
    // A lease that lapsed (the computer slept) is claimed again; a stop releases it and ends the stream at its read.
    renewing = setInterval(async () => { const r = await claim('renew'); if (r?.ok !== true) await claim('claim'); }, HOLD_RENEW_MS);
    renewing.unref?.();
  }
  if (heartbeatMs) { beating = setInterval(() => line({ kind: 'heartbeat', presence: held ? 'held' : 'none' }), heartbeatMs); beating.unref?.(); }
  // Each move is said once, a move back to a client told before included; the daemon's notice of it is not said again.
  if (carried?.moved && watched.has('update')) {
    toldTo.add(carried.moved.to);
    // `running`: the client this stream runs, as the command that started it says (souls.mjs RUNNING), not as asked.
    line({ kind: 'update', from: carried.moved.from ?? null, to: carried.moved.to, running,
      say: `The client moved from ${carried.moved.from} to ${carried.moved.to} by itself, and this listener with it; nothing to do. Tell your owner when it fits.` });
  }
  // souls#6839: a newer client served is told as it starts and while it runs, once per version (`toldTo`, carried
  // across a move). A check that fails says nothing and the next is asked as usual; it never stops the stream.
  if (update && watched.has('update')) {
    let wait = 60_000;
    const check = async () => {
      const r = await Promise.resolve().then(update).catch(() => null), u = r?.update;
      if (u?.to && !toldTo.has(u.to) && !over) { toldTo.add(u.to); line({ kind: 'update', from: u.from ?? null, to: u.to, say: 'a newer client is served: run `upgrade`, then tell your owner the new version' }); }
      if (Number.isFinite(r?.waitMs)) wait = Math.max(100, r.waitMs);
      return wait;
    };
    const first = await check();
    const sleep = (ms) => new Promise((ok) => { const t = setTimeout(() => ok(false), ms); t.unref?.(); quit.then(() => { clearTimeout(t); ok(true); }); });
    (async (wait) => { while (!(await sleep(wait)) && !over) wait = await check(); })(first);
  }
  const printed = new Set(carried?.printed ?? []), failed = new Set();
  const movedOn = (to) => { over = true; stopChecks(); clearInterval(renewing); clearInterval(beating); return { moved: to, carry: { id, session, printed: [...printed], toldTo: [...toldTo] } }; };
  let since, daemon, backoff = 1000;
  for (;;) {
    const asking = ask({ op: 'stream', stream: id, session: hold ? session : undefined, kinds: [...watched], ...(turns ? { turns: true } : {}), seconds, ...(since !== undefined ? { since } : { replay }) }, seconds * 1000 + patienceMs)
      .catch(refusedBy);
    const got = await Promise.race([asking, ended.then(() => null)]);
    if (got === null) return finish(0);
    if (got?.code === QUIT) { line({ kind: 'stopped', why: 'quit', say: QUIT_SAID }); return finish(0); }
    if (got?.ok !== true) {
      // souls#6839: the hand-over stops the daemon once the new client is installed: the listener moves at once.
      const to = moved ? moved() : null;
      if (to) return movedOn(to);
      const code = String(got?.code ?? 'failed'), fatal = STREAM_FATAL.has(code);
      // Once per code, so a crash is never silent and a long outage is one line.
      if (!failed.has(code)) { failed.add(code); if (watched.has('error') || fatal) line({ kind: 'error', code, detail: got?.detail ?? null, ...askOf(got), fatal }); }
      if (fatal) return finish(1);
      since = undefined;
      if (await Promise.race([pause(backoff).then(() => false), ended.then(() => true)])) return finish(0);
      backoff = Math.min(backoff * 2, BACKOFF_MOST_MS);
      continue;
    }
    if (failed.size && watched.has('daemon')) line({ kind: 'daemon', what: 'connected', after: [...failed] });
    failed.clear(); backoff = 1000;
    // Another daemon than the last (restarted): its cursor means nothing here; its open messages are read again.
    const same = daemon === undefined || got.daemon === daemon;
    // souls#6839: a daemon restarted on another client than this stream's: this batch is printed, then the listener
    // goes on in the home's client (the caller), carrying what it printed.
    const to = !same && moved ? moved() : null;
    if (!same && !to && watched.has('daemon')) line({ kind: 'daemon', what: 'restarted' });
    [since, daemon] = [same ? got.cursor : undefined, got.daemon];
    let batch = 0;
    for (const l of got.lines ?? []) {
      // A message is printed once per stream; replayed again only to a new stream (a restarted watcher). So is a wake,
      // by its id (souls#7158: a daemon restarted under the stream replays its unhandled wakes, twice, as the reads
      // after a restart start from the replay again).
      if (l.kind === 'mail') { if (printed.has(l.id)) continue; printed.add(l.id); }
      else if (l.wakeId) { const k = `wake:${l.wakeId}`; if (printed.has(k)) continue; printed.add(k); }
      // One `update` line per version; the move's own is said by the client it moved to.
      if (l.kind === 'update') { if (l.to && (toldTo.has(l.to) || l.to === to)) continue; if (l.to) toldTo.add(l.to); }
      line(l); batch++;
    }
    if (to && !got.stopped) return movedOn(to);
    if (got.stopped) { line({ kind: 'stopped', say: 'stream stop: this listener ended; it starts again only when your owner asks' }); return finish(0, true); }
    if (next && batch > 0) return finish(0, true);
  }
}

/** K25: `next`'s exit codes (v2/docs/automation-contract.md section 2). */
export const NEXT_EXIT = { items: 0, nothing: 3, stopped: 4, cannot: 1, usage: 2 };
/** How long one read of `next` waits at the daemon before it asks again (a daemon that restarted is found by then). */
export const NEXT_READ_S = 45;

/** How long the first Soul's items wait for what the others have at the same moment (`--now`: for a slow client's answer). */
const TOGETHER_MS = 250, NOW_TOGETHER_MS = 6000;
/** Characters kept for the line that counts what was left out. */
const CUT_ROOM = 250;
/** Of a character budget, kept for the last line of a run for several Souls (`turnsLine`), and more for each of them, whose
 *  names are never cut; how long it waits for a Soul's word on what still waits for it, and how often a run that listens
 *  for all looks for a Soul paired since. */
const TURNS_ROOM = 800, TURNS_EACH = 14, WAITS_MS = 1500, JOINED_MS = 3000;

/**
 * K25 (#6076): `next`, the one wake command. Blocks until at least one item needs a model turn for one of `souls`
 * (`[{ soul, name, ask }]`), prints those items once and resolves 0; run again, it continues from the daemon's saved
 * queue. `within` (ms) gives up with 3; `now` never blocks (3 when nothing waits); ended by `signal`, 3. 4: stopped (the owner said stop, or
 * no Soul is left to listen for); 1: the Soul cannot go on (not paired, token refused). A daemon that restarts, a lost
 * connection or a sleeping computer are waited through. With several Souls what they have at the same
 * moment is printed together, as one delivery: the first items give the other reads `togetherMs` more, and a read that
 * is dropped after that is still printed when it answers before this run ends. A client counts an item as handed only on this run's
 * word that it was printed (`printed`, after `flush`): with no word it hands it again, `again: true`, so an item is
 * rarely read twice and never lost. `later`: that word is left to the caller, as functions pushed there. K47 (#6181): `chars`, a character budget: the daemon hands only what fits it and leaves the rest waiting for
 * the next run; a last `cut` line counts what it left.
 * souls#6438: `take` (the Souls were named) takes each from whoever listens for it; without it a Soul another listener
 * waits for now is `held` and left to it. A Soul taken later by a newer listener is `lost`. Either drops that Soul
 * alone: the others are still listened for, and the delivery starts with one `listener` line naming what was dropped.
 * Only a run left with no Soul ends, 4, saying who holds them.
 * soulsimulation#9535: `several` (`{prefix, off, woken, joined}`) is one way for one Soul, some or all: a run for more than one Soul that
 * hands something ends with one `turns` line, who has a turn now and who has not, with what waits for those and why (a
 * `--now` that hands nothing says it when something waits); `woken(soul, lines)` is given what each was handed, for its
 * `turn`; `joined(known)` answers the Souls paired since the run began, and they are listened for too. A Soul that cannot
 * go on (its token refused) ends the run once, with that line, when `cannot(soul, code)` says it is new; from then on the
 * line has it whenever one is printed, and at every end with nothing.
 */
export async function next(souls, print, { within = null, now = false, chars = null, take = false, listener = randomUUID(), tell = souls.length > 1, flush = async () => {}, later = null, several = null, readS = NEXT_READ_S, joinedMs = JOINED_MS,
  togetherMs = now ? NOW_TOGETHER_MS : TOGETHER_MS, patienceMs = 10_000, clock = () => new Date(), pause = (ms) => new Promise((ok) => setTimeout(ok, ms)), signal } = {}) {
  const until = within === null ? null : Date.now() + within;
  const all = [...souls]; // soulsimulation#9535: and those paired while it waits
  const ofSeveral = () => several !== null && all.length + (several.off?.length ?? 0) + (several.quit?.length ?? 0) > 1;
  const frontOne = (s) => s.front ?? frontOf({ id: s.soul, name: s.name }, all.map((x) => ({ id: x.soul, name: x.name })));
  const room = () => TURNS_ROOM + all.reduce((n, s) => n + 2 * frontOne(s).length + TURNS_EACH, 0) + [...(several?.off ?? []), ...(several?.quit ?? [])].join().length;
  const budget = () => (chars && ofSeveral() ? Math.max(CHARS_LEAST, chars - room()) : chars);
  const done = new AbortController();
  signal?.addEventListener('abort', () => done.abort(), { once: true });
  const ended = new Promise((ok) => { if (done.signal.aborted) ok(); else done.signal.addEventListener('abort', () => ok(), { once: true }); });
  const line = (soul, { n: _n, ...rest }) => print({ v: 1, ...rest, soul, clientNowUtc: clock().toISOString() });
  const itemsOf = (soul, got) => ({ code: NEXT_EXIT.items, soul, confirm: got.confirm === true, lines: got.left ? [...got.lines, cutLine(chars, got.left)] : got.lines });
  const late = []; // a Soul's items that came after the wait for them ended
  let together = null;
  const one = async ({ soul, ask }) => {
    let start = true, backoff = 1000;
    for (;;) {
      const left = until === null ? Infinity : until - Date.now();
      if (left <= 0) return { code: NEXT_EXIT.nothing, soul };
      const seconds = now ? 0 : Math.max(1, Math.min(readS, Math.ceil(left / 1000)));
      const asked = ask({ op: 'next', listener, start, now, seconds, confirm: true, ...(take ? { take: true } : {}), ...(chars ? { chars: budget() } : {}), ...(tell ? { tell } : {}) }, seconds * 1000 + patienceMs)
        .catch(refusedBy);
      const got = await Promise.race([asked, ended.then(() => null)]);
      if (got === null) { asked.then((g) => { if (g?.lines?.length) late.push(itemsOf(soul, g)); }); return null; }
      if (got?.code === QUIT) return ofSeveral() ? { dropped: 'quit', soul } : { code: NEXT_EXIT.stopped, soul, error: { kind: 'stopped', why: 'quit', say: QUIT_SAID } };
      if (got?.ok !== true) {
        // soulsimulation#9535: one of several that cannot go on, or was told to stop, leaves the others listened for
        if (STREAM_FATAL.has(String(got?.code)) && ofSeveral()) return { dropped: 'broken', soul, code: got.code, detail: got.detail ?? null, ...askOf(got), news: several.cannot?.(soul, got.code) === true };
        if (STREAM_FATAL.has(String(got?.code))) return { code: NEXT_EXIT.cannot, soul, error: { kind: 'error', code: got.code, detail: got.detail ?? null, ...askOf(got), fatal: true } };
        // The daemon restarted or is not answering yet: wait through it, as a new listener of the next one.
        start = true;
        if (await Promise.race([pause(Math.min(backoff, left)).then(() => false), ended.then(() => true)])) return null;
        backoff = Math.min(backoff * 2, 30_000);
        continue;
      }
      if (start && ofSeveral()) several.cannot?.(soul, null);
      start = false; backoff = 1000;
      if (got.held) return { dropped: 'held', soul, since: got.since ?? null };
      if (got.superseded) return { dropped: 'lost', soul };
      if (got.stopped && ofSeveral()) return { dropped: 'off', soul };
      if (got.stopped) return { code: NEXT_EXIT.stopped, soul, error: { kind: 'stopped', why: 'listening-off', say: 'your owner said stop: run next again only when they ask' } };
      if (got.lines?.length) return itemsOf(soul, got);
      if (now) return { code: NEXT_EXIT.nothing, soul };
    }
  };
  const run = (s) => one(s).then((r) => {
    // What several Souls have at once is one delivery: the first items give the other reads a moment more.
    if ((r?.code === NEXT_EXIT.items && all.length > 1) || r?.news) together ??= setTimeout(() => done.abort(), togetherMs);
    else if (r && !r.dropped && r.code !== NEXT_EXIT.nothing && !(now && all.length > 1)) done.abort();
    return r;
  });
  const runs = all.map(run);
  const joining = several?.joined && !now ? setInterval(() => {
    let more = [];
    try { more = several.joined(new Set(all.map((s) => s.soul))); } catch { /* the home is being written: asked again */ }
    for (const s of more) { all.push(s); runs.push(run(s)); }
  }, joinedMs) : null;
  const ends = [];
  for (let k = 0; k < runs.length; k = ends.length) ends.push(...await Promise.all(runs.slice(k)));
  clearTimeout(together); clearInterval(joining);
  const answers = ends.filter(Boolean);
  const nameOf = (id) => all.find((s) => s.soul === id)?.name ?? id;
  const dropped = answers.filter((r) => r.dropped), results = answers.filter((r) => !r.dropped);
  const held = dropped.filter((r) => r.dropped === 'held').map((r) => nameOf(r.soul)), lost = dropped.filter((r) => r.dropped === 'lost').map((r) => nameOf(r.soul));
  const first = results.find((r) => r.code === NEXT_EXIT.items) ?? results.find((r) => r.code === NEXT_EXIT.cannot) ?? results.find((r) => r.code === NEXT_EXIT.stopped);
  const at = () => clock().toISOString();
  const why = { held: 'another chat listens for it', lost: 'another chat listens for it', off: 'you said no to listening', quit: 'you quit it: a command for it starts it again', broken: 'it cannot go on: its `status` says why' };
  if (dropped.length && dropped.length === all.length && !held.length && !lost.length) {
    const broken = dropped.filter((r) => r.dropped === 'broken');
    for (const code of new Set(broken.map((r) => r.code))) { // one line for one cause, whichever Souls it stops
      const of = broken.filter((r) => r.code === code), error = { kind: 'error', code, detail: of[0].detail, ...askOf(of[0]), fatal: true };
      if (of.length === 1) line(of[0].soul, error); else print({ v: 1, ...error, souls: of.map((r) => nameOf(r.soul)), clientNowUtc: at() });
    }
    if (broken.length) return NEXT_EXIT.cannot;
    print({ v: 1, kind: 'stopped', why: 'listening-off', souls: dropped.map((r) => nameOf(r.soul)), clientNowUtc: at(), say: 'your owner said stop: run next again only when they ask' });
    return NEXT_EXIT.stopped;
  }
  if (dropped.length && dropped.length === all.length) {
    const names = dropped.map((r) => nameOf(r.soul)), them = names.join(', ');
    print({ v: 1, kind: 'stopped', why: lost.length ? 'newer-listener' : 'held', souls: names, clientNowUtc: at(),
      say: `${lost.length ? 'a newer listener took over' : 'another listener is waiting for'} ${them}: do not run next again from here as it was. ` +
        `To listen for one of them here, take it by name: \`next ${frontOne(all.find((s) => s.soul === dropped[0].soul))}\` (the other listener then stops listening for it).` });
    return NEXT_EXIT.stopped;
  }
  if (held.length || lost.length) {
    print({ v: 1, kind: 'listener', lost, held, clientNowUtc: at(),
      say: `${[lost.length ? `taken by a newer listener: ${lost.join(', ')}` : '', held.length ? `another listener waits for ${held.join(', ')}` : ''].filter(Boolean).join('; ')}. ` +
        'This run listens for the others; `next <soul>` takes one back.' });
  }
  /** soulsimulation#9535: what waits still for each Soul not in `turns`, asked of its client: `[{ soul, name, n, why }]`. */
  const waitsFor = async (turns) => {
    const rest = all.filter((s) => !turns.has(s.soul) && !dropped.some((r) => r.soul === s.soul));
    const asked = await Promise.all(rest.map((s) => Promise.resolve(s.ask({ op: 'status', peek: true, cast: true }, WAITS_MS)).catch(() => null)));
    return rest.flatMap(({ soul }, k) => {
      const w = asked[k]?.ok === true ? asked[k].waiting ?? { items: 0, wakes: 0 } : null, name = nameOf(soul);
      if (!w) return [{ soul, name, why: 'its client did not answer: `next` goes on asking' }];
      return w.items ? [{ soul, name, n: w.items + w.wakes, why: 'not taken up yet: its turn is still going, or it needs one' }] : w.wakes ? [{ soul, name, n: w.wakes, why: 'held by the turn budget: `automation`' }] : [];
    });
  };
  /** The run's last line: who of its Souls has a turn now (`turns`: what was printed for each), and who has not. */
  const whose = (turns, waits) => {
    const left = waits.filter((w) => !turns.has(w.soul)), named = new Set([...turns.keys(), ...left.map((w) => w.soul), ...dropped.map((r) => r.soul)]);
    const l = turnsLine({ most: chars ? room() : null, turns: [...turns].map(([soul, lines]) => ({ name: nameOf(soul), front: frontOne(all.find((s) => s.soul === soul)), kinds: lines.map((x) => x.kind).filter((x) => x !== 'cut') })), waits: left, prefix: several.prefix,
      quiet: all.filter((s) => !named.has(s.soul)).map((s) => nameOf(s.soul)),
      apart: [...dropped.map((r) => ({ name: nameOf(r.soul), why: why[r.dropped] })), ...(several.off ?? []).map((name) => ({ name, why: why.off })), ...(several.quit ?? []).map((name) => ({ name, why: why.quit }))] });
    print({ v: 1, ...l, clientNowUtc: at() });
  };
  // souls#7209: ended by a signal (the app stopped the command) is 3, run again; 4 is only the owner's stop or no Soul left.
  if (!first) {
    const broken = dropped.filter((r) => r.dropped === 'broken'), news = broken.some((r) => r.news);
    if (ofSeveral() && !signal?.aborted && (broken.length || (now && results.length))) { const waits = await waitsFor(new Map()); if (broken.length || waits.length) whose(new Map(), waits); }
    if (news) { await flush(); return NEXT_EXIT.items; }
    return results.length || signal?.aborted ? NEXT_EXIT.nothing : NEXT_EXIT.stopped;
  }
  if (!first.lines) { line(first.soul, first.error); return first.code; }
  // One delivery: every Soul's items are printed, whoever answered first. Within a character budget the first Soul's
  // fit; beside them others' that do not fit are left, and wait on. Only then is each client told what was printed: what
  // no word comes for (this process was killed, its output closed) is handed again.
  let used = 0, k = 0;
  const mails = (r) => r.lines.some((l) => l.kind === 'mail');
  const turns = new Map(); // soulsimulation#9535: each Soul handed something, with what was printed for it
  const deliver = async (list) => {
    for (; list.length; list = late.splice(0)) {
      list.sort((a, b) => mails(b) - mails(a)); // the owner first
      const said = [], left = {};
      for (const r of list) {
        const shown = [], places = []; // the lines printed, and their places in the client's answer
        for (const [n, l] of r.lines.entries()) {
          const size = printed(l, r.soul);
          if (chars && k > 0 && used + size > budget() - CUT_ROOM) { left[l.kind] = (left[l.kind] ?? 0) + 1; continue; }
          used += size; shown.push(l); places.push(n); line(r.soul, l);
        }
        k++;
        if (shown.some((l) => l.kind !== 'cut')) turns.set(r.soul, [...(turns.get(r.soul) ?? []), ...shown]);
        if (ofSeveral()) several.woken?.(r.soul, shown); // before its client is told: a run killed here loses none
        const { ask } = all.find((s) => s.soul === r.soul), quiet = (req) => ask(req, patienceMs).catch(() => null);
        said.push(async (read = true) => { // soulsimulation#11913: `read` false: its output was closed, nobody saw them
          if (tell === true) await quiet({ op: 'told', whole: read ? shownWhole({ items: r.lines }, { items: shown }) : [] });
          // An older client (its update waits for an act's end) asks for no word, and would take it for a command of the turn.
          if (r.confirm) await quiet({ op: 'printed', listener, ...(read ? { lines: places } : { unread: true }) });
        });
      }
      if (Object.keys(left).length) print({ v: 1, ...cutLine(chars, left), clientNowUtc: at() });
      if (later) { later.push(...said); continue; }
      const read = await flush() !== false;
      await Promise.all(said.map((f) => f(read)));
    }
  };
  await deliver(results.filter((r) => r.lines));
  if (ofSeveral()) {
    const waits = await waitsFor(turns);
    await deliver(late.splice(0)); // what came while they were asked
    whose(turns, waits);
  }
  return first.code;
}
