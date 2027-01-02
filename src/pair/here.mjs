// Pairing in two plain steps (N13, Gene's decision of 28 Nov, split as the coordinator asked): `pair` asks the world
// for a Soul, prints the link and the short code, keeps the request and ends at once; nothing is left running. The
// agent shows its person the link and the code and tells them what comes next. The same call with --wait, or `start` (`startWait`), waits in the
// foreground for the person's answer, bounded: approved, it keeps the token, and the caller starts the Soul's client
// in the background (exit 0); refused or declined, nothing joined (exit 1); past its bound, still waiting (exit 2: run
// start again). Nothing runs in the background before the approval.
//
// The request waiting is kept in `<home>/pairing.json` (mode 0600: its secret fetches the token once, and is never
// printed), with the pid of the `start` waiting on it. Each outcome is a line in `<home>/pairing.log`, as before.
// - A `pair` or `start` while a `start` waits on the request is refused `pairing-busy`; a `start` with no request
//   waiting and no Soul paired, `pairing-none`. A request that is there and cannot be read or written just now (Windows,
//   while another process has the file) is refused `pairing-unread`, and kept.
// - A world creator's agent pairs in the same two steps (`god pair`, `god start`: `creator/souls-god.mjs`), with its
//   grant kept in the request and its own words (CREATOR_WORDS).
// - `pair <world>` again for the same world within ten minutes gives the same request (the same code: the card the
//   person may already have open); after that it asks afresh, so the card shows on the world page again (the page
//   lists requests of the last ten minutes). #6304: a request asked afresh supersedes the one this folder waited on
//   (the directory refuses the old one `superseded`, and its card says so). A world creator's requests are kept per
//   world (`pairing-god-<world>.json`, #6304 G4): godmode asked in two worlds keeps both waiting, and `god start` waits
//   for all of them. A Soul's `pair` for another world while this folder's Soul request is younger than ten minutes is
//   refused `pairing-other-world`, never a silent overwrite.
// - souls#6415: one home serves every chat on a machine. A young request is never given again under another `--name`:
//   that `pair` is refused `pairing-other-soul`, naming the Soul waiting. Two pairs at once ask in turn (`asking`).
// - souls#6416: `pair <world> --name "<Name>" --wait` is both steps in one process (`waitWords`): the same call at every
//   stage. A home that already holds a Soul of that world answers it (`soulsIn`), and another name there is refused
//   `soul-here` unless `--another` is said; nothing is asked of the world for either.
// - souls#6778: the world page lists a request for ten minutes. A `start` on an older one asks the world once more (the
//   person may have approved it by its link), and if there is still no answer says the card has gone and gives the one
//   command that asks again (`expired`, exit 1): it never waits on for a card nobody can see.

import { appendFileSync, chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { basename, join } from 'node:path';
import { addressOf, markIn, pairAddress } from './address.mjs';
import { POST_WITHIN_MS, pair } from './pair.mjs';
import { heldNote, isHeld, moveHeld, readHeld, removeHeld, whileGoing, whileHeld } from '../home/held.mjs';
import { CREDENTIALS, Refused, readJson, runtimeOf, soulsWithTokens, worldsOf } from '../home/home.mjs';
import { keyAt, keyHeld } from '../home/world-key.mjs';
import { mustKeep } from '../home/keeps.mjs';
import { request } from '../daemon/client.mjs';
import { commandPrefix } from '../cli/help-text.mjs';
import { commandName, commandWord } from '../cli/command-names.mjs';
import { sawPaired } from '../home/first-day.mjs';

/** How long `start` waits for the answer by default: under the two minutes a harness gives a command by default. */
export const PAIR_WITHIN_S = 90;
/** souls#6416: how long `pair --wait` waits: the first install, the wait and the client's start (up to 30 s) all fit in
 *  the two minutes an app gives one command. */
export const PAIR_WAIT_S = 60;
/** A waiting request this young is waited for again by a new `pair` for the same world (the page lists ten minutes). */
const RESUME_WITHIN_MS = 10 * 60_000;
const FILE = 'pairing.json', LOG = 'pairing.log';
/** souls#6415: the ask under a `<file>.asking` lock is one directory POST, bounded by POST_WITHIN_MS; a lock older than
 *  this was left by a pair that ended during its ask, whatever its pid says now (a pid is reused). */
const ASKING_STALE_MS = 4 * POST_WITHIN_MS;

/** #6304 G4: a world creator's request is kept per world (`pairing-god-<world>.json`), so one home holds a pending
 *  request for each world it asks godmode in; a Soul's stays `pairing.json`. */
export const godFile = (world) => `pairing-god-${String(world).replace(/[^a-z0-9-]/gi, '_')}.json`;

/** Every world creator's request this home is waiting on: the per-world files, and an older client's `pairing.json`
 *  when it holds a creator's request. `[{file, held}]`. */
export function godWaiting(home) {
  let names = [];
  try { names = readdirSync(home).filter((n) => /^pairing-god-[\w-]+\.json$/.test(n)); } catch { /* no home yet */ }
  const out = names.map((file) => ({ file, held: waitingIn(home, file) })).filter((w) => w.held?.secret);
  const legacy = waitingIn(home);
  if (legacy?.secret && legacy.creator) out.push({ file: FILE, held: legacy });
  return out;
}

/**
 * The request this home is waiting on (`pairing.json`, or `file`), or null: there is no such file, or it holds none
 * (its bytes do not parse, which no writer here leaves). A file that is there and does not open is refused
 * `pairing-unread`: read as none, a waiting person's agent was told to pair first, and would have asked again.
 */
export function waitingIn(home, file = FILE) {
  let text;
  try { text = readHeld(join(home, file)); } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null;
    throw unkept('read', e);
  }
  try { return JSON.parse(text); } catch { return null; }
}

/**
 * A file of this home that could not be read or written as the answer arrived: the request stays kept, and the same
 * command waits for it again. Named by its file name alone (`credentials.json`, never a path of this computer). A file
 * still held after every try may be one this computer's rules keep from the client (a sandbox, an agent's file rules):
 * so a second refusal of it is said to need its owner, never a third run. Short enough for a refusal's 200 characters.
 */
function homeUnkept(e) {
  const file = e.path ? basename(String(e.path)).replace(/(\.\d+)?\.tmp$/, '') : 'a file of this home';
  return new Refused('home-unreadable', isHeld(e)
    ? `${file} could not be read or written (${e.code}). Held a moment: run the same command again. Refused again: this computer's rules likely block it; tell your owner`
    : `${file} could not be read or written (${e.code}): run the same command again`);
}

/** A pairing file that could not be read or written just now. `kept`: the request, if there is one, is as it was. */
const unkept = (what, e) => Object.assign(new Refused('pairing-unread', `the pairing request kept in this home could not be ${what}${heldNote(e) || ` (${e.code ?? 'failed'}): run the same command again`}`), { kept: true });

function keep(home, held, file = FILE) {
  const f = join(home, file);
  try {
    mkdirSync(home, { recursive: true, mode: 0o700 });
    whileHeld(() => writeFileSync(`${f}.tmp`, JSON.stringify(held) + '\n', { mode: 0o600 }));
    chmodSync(`${f}.tmp`, 0o600);
    moveHeld(`${f}.tmp`, f);
  } catch (e) { throw unkept('written', e); }
}

const log = (home, line) => whileHeld(() => appendFileSync(join(home, LOG), JSON.stringify(line) + '\n', { mode: 0o600 }));

const alive = (pid) => { if (!pid || pid === process.pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** The request `start` would wait on, as `pair` printed it: `{link, code, world}`, or null. */
export function askedIn(home) {
  const held = waitingIn(home);
  return held?.secret ? { link: held.link, code: held.code, world: held.world, name: held.name ?? null } : null;
}

const busy = (held) => { if (held && alive(held.pid)) throw new Refused('pairing-busy', `a start in this home is already waiting for this request's answer (pid ${held.pid}); let it finish, or stop it first`); };

/** What the two steps say to a Soul's agent (the default) and to a world creator's (`god pair`, `god start`). */
export const SOUL_WORDS = {
  // told before anything runs: what waits, what then runs on their computer, and how it stops
  asked: (name, again = askAgain({})) => `Waiting for your user's approval on the page; nothing is running. Give them the whole link and the code in a message of your own: ` +
    `they may have no page open. They open it signed in, check the code, and approve or decline. Then run \`${again}\`: it waits for their answer and ` +
    `starts ${name || 'the Soul'}'s client in the background here, which writes only in \`.souls\` and runs until \`${commandPrefix()} quit\` or Disconnect on ${name ? `${name}'s` : 'its'} card.`,
  none: `no request is waiting in this home: \`${commandPrefix()} pair <world> --name "<Name>"\` asks for one`,
  declined: 'Your user declined this request on the page: nothing joined the world and nothing is running. Do not ask again unless they tell you to.',
  refused: (code) => `Not approved (${code}): nothing joined the world and nothing is running. \`${commandPrefix()} pair <world> --name "<Name>"\` asks again with a new code.`,
  waiting: (bound) => `No answer yet after ${bound} s; nothing is running. Once your user says they have answered, run \`${commandPrefix()} start\` again: it waits for this same request.`,
  expired: (held) => `${held.name ? `${held.name}'s card` : 'The card'} left the world page after ten minutes with no answer, so nothing joined the world and nothing is running. ` +
    `\`${askAgain(held)}\` asks again: a new card on the page, with a new code.`,
};
/** souls#6778: the one command that asks again for the request `held`, and waits for its answer: its world as it was
 *  first named (`<world>` for a request kept before the address was), and its Soul's name. */
function askAgain(held) {
  return `${commandPrefix()} pair ${held.url ? commandWord(addressOf(held.url)) : '<world>'} --name ${held.name ? commandName(held.name) : '"<Name>"'} --wait`;
}
/** souls#6416: what `pair --wait` says: it waits itself, so the agent is never told to end its turn; `again` is the
 *  same command, which waits for the same request. */
export const waitWords = (again) => ({
  ...SOUL_WORDS,
  asked: (name) => `Waiting here for your user's approval on the page; nothing runs until they approve. They open the link signed in, ` +
    `check ${name || 'the Soul'}'s name and the code, and approve or decline; approved, this command starts ${name || 'the Soul'}'s client.`,
  waiting: (bound) => `No answer yet after ${bound} s; nothing is running. Run the same command again: \`${again}\` waits for this same request, with the same code. Your user may have no page open: give them the link and the code in a message of your own first.`,
});
export const CREATOR_WORDS = {
  asked: () => `Waiting for the world owner's approval on the page; nothing is running. Give them the link and the code. When they say they have answered, run \`${commandPrefix()} god start\`.`,
  none: `no request is waiting in this home: \`${commandPrefix()} god pair <world> --creator <grant>\` asks for one`,
  declined: 'The world\'s owner declined this request on the page: nothing joined the world and nothing is running. Do not ask again unless they tell you to.',
  refused: (code) => `Not approved (${code}): nothing joined the world and nothing is running. \`${commandPrefix()} god pair <world> --creator <grant>\` asks again with a new code.`,
  waiting: (bound) => `No answer yet after ${bound} s; nothing is running. Run \`${commandPrefix()} god start\` again: it waits for this same request.`,
  approved: `Approved: this computer's agent is this world's creator. \`${commandPrefix()} god status\` next.`,
};

/**
 * `pair <url> [--name <Name>]`: asks the world and keeps the request, or gives the same world's young request again.
 * `say(line)` prints the JSON line for the agent. Resolves to the answer: `{ok, step: 'approve', link, code, say}`.
 * A world creator's `god pair <url> --creator <grant>` is the same with `creator` (its grant) and CREATOR_WORDS.
 */
export async function pairAsk({ home, url, name, label, creator, soul, force = false, look, lookRefused, words = SOUL_WORDS, say = () => {}, now = Date.now }) {
  const { url: at, mark } = markIn(url), address = await pairAddress(at);
  // #6304 G4: a world creator's request is kept per world, so asking godmode in Eden and then Mars keeps both
  const file = creator ? godFile(address.world) : FILE;
  mustKeep(home); // before the home's own request file, so the refusal names the folder
  // souls#6415: one home serves every chat on the machine, so two pairs at once ask in turn, never both
  const release = asking(home, file);
  try { return await asked1({ home, address, url: at, mark, file, name, label, creator, soul, force, look, lookRefused, words, say, now }); } finally { release(); }
}

/**
 * souls#6415: one `pair` at a time asks for a home's request file: `<file>.asking` is made exclusively and holds its
 * pid; another `pair` meanwhile is refused `pairing-busy`. One left by a pair that ended (its pid gone, or older than
 * ASKING_STALE_MS whatever its pid) is moved aside by a rename, so two pairs that find it together take it over once.
 */
function asking(home, file) {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const lock = join(home, `${file}.asking`), mine = String(process.pid);
  for (let tries = 0; ; tries++) {
    try {
      whileGoing(() => writeFileSync(lock, mine, { flag: 'wx', mode: 0o600 })); // one just being removed (Windows) is waited for
      // released only while it is still this pair's: one taken over as stale is another's by then
      return () => { try { if (readFileSync(lock, 'utf8') === mine) rmSync(lock, { force: true }); } catch { /* gone */ } };
    } catch (e) {
      if (e.code !== 'EEXIST' || tries > 2) throw e;
      let held = '', at = 0;
      try { held = readFileSync(lock, 'utf8'); at = statSync(lock).mtimeMs; } catch { continue; /* gone meanwhile */ }
      const pid = Number(held), busy = () => new Refused('pairing-busy', `another pair in this home is asking the world right now${pid ? ` (pid ${pid})` : ''}; run this pair again once it has answered`);
      // young: a live pid is asking, and a lock with no pid yet is being written
      if (Date.now() - at < ASKING_STALE_MS && (!pid || alive(pid))) throw busy();
      const aside = `${lock}.${mine}.stale`;
      try { renameSync(lock, aside); } catch { continue; /* another pair moved it first: ask again */ }
      // what was moved is the stale lock read above, or another pair's new one taken in between: that goes back
      let moved = '', movedAt = 0;
      try { moved = readFileSync(aside, 'utf8'); movedAt = statSync(aside).mtimeMs; } catch { /* gone */ }
      if (moved !== held || movedAt !== at) { try { renameSync(aside, lock); } catch { /* gone */ } throw busy(); }
      rmSync(aside, { force: true });
    }
  }
}

async function asked1({ home, address, url, mark, file, name, label, creator, soul, force, look, lookRefused, words, say, now }) {
  let held = waitingIn(home, file);
  busy(held);
  const same = held?.secret && held.world === address.world && held.directory === address.directory;
  const young = held?.secret && now() - held.asked < RESUME_WITHIN_MS;
  // #6304 A3: a Soul's request waits alone in its folder: a young one for another world is never silently replaced;
  // this `pair` is refused, naming it.
  if (young && !same) {
    throw new Refused('pairing-other-world', `a request for ${held.name ?? 'a Soul'} in ${held.world} is waiting for your approval (code ${held.code}): ` +
      'answer it on the page first');
  }
  // souls#6415: a young request for another Soul is never given again under this name, nor replaced: one home serves
  // every chat, and the request waiting may be another chat's.
  if (young && same && !creator && name && (held.name ?? '').toLowerCase() !== name.toLowerCase()) {
    const who = held.name ?? 'an unnamed Soul';
    throw new Refused('pairing-other-soul', `this home waits on the request for ${who} (code ${held.code}): \`${commandPrefix()} start\` finishes it, ` +
      `or your user declines it on the page; then pair ${name} again`);
  }
  // #6304 A3: asked afresh for the same world, the new request supersedes the old one at the directory (its card says
  // "Replaced"), proved by the old request's secret, which goes only to the directory that issued it.
  const replaces = same ? held.secret : undefined;
  // soulsimulation/soulsimulation#11909: a request that asks again for the one that ran out is for the same page still
  mark = creator ? undefined : mark ?? (same ? held.mark : undefined);
  // The same world's young request is given again (the same code); #6304 G2: --force no longer asks afresh.
  if (held && !(young && same && (held.creator ?? null) === (creator ?? null))) held = null;
  if (held) name = held.name ?? undefined;
  const answer = (link, code) => ({ ok: true, step: 'approve', link, code, ...(held ? { resumed: true } : {}), ...(creator ? { next: 'start' } : {}), say: words.asked(name, creator ? undefined : askAgain({ url, name })) });
  if (held) {
    const resumed = { ...answer(held.link, held.code), ...(held.look ? { look: held.look } : {}), ...(held.look_refused ? { look_refused: held.look_refused } : {}),
      ...(look !== undefined || lookRefused !== undefined ? { look_note: 'resumed the original pairing; its look was not changed' } : {}) };
    say(resumed); return resumed;
  }
  let asked;
  await pair({
    home, ...address, device: hostname().slice(0, 64), label, name: name || undefined, ...(creator ? { creator } : {}), ...(soul ? { soul } : {}), ...(look ? { look } : {}), ...(mark ? { mark } : {}), force: !!force, replaces, now, until: now(),
    onAsked: ({ secret, link, code, interval, polled, lookRefused: refused, lookKept }) => {
      const reason = lookRefused ?? refused ?? (look && !lookKept ? 'look-unconfirmed: the directory did not confirm this look' : undefined);
      const receipt = reason ? { look_refused: reason } : lookKept ? { look: 'kept' } : {};
      keep(home, { ...address, url, ...(mark ? { mark } : {}), label, name: name ?? null, ...(creator ? { creator } : {}), ...(force ? { force: true } : {}), secret, link, code, interval, polled, asked: polled, pid: null, ...receipt }, file);
      writeFileSync(join(home, LOG), '', { mode: 0o600 });
      log(home, { ok: true, step: 'approve', link, code });
      // souls#7561: the directory kept the look for the Soul's birth, or named why not (the pairing goes on)
      asked = { ...answer(link, code), ...receipt };
      say(asked);
    },
  });
  return asked;
}

/**
 * `start` with a request waiting: waits here for the answer, at most `within` seconds. `tell(text)` writes plain words
 * for the person (stderr). Resolves to the answer, with `exit`: 0 approved (the token kept; the caller starts the
 * client), 1 refused, 2 still waiting.
 */
export async function startWait({ home, file = FILE, within = PAIR_WITHIN_S, tell = () => {}, words = SOUL_WORDS, unit, sleep, now = Date.now }) {
  const held = waitingIn(home, file);
  if (!held?.secret) throw new Refused('pairing-none', words.none);
  busy(held);
  const bound = Math.max(0, Math.min(600, Number(within) || 0));
  let asked = { ...held };
  const mark = (extra) => { asked = { ...asked, ...extra }; keep(home, { ...asked, pid: process.pid }, file); };
  mark({});
  // souls#6778: a request older than the ten minutes the page lists it has no card to answer: the world is asked once
  // more (approved by its link meanwhile, the Soul arrives), never waited on
  const gone = !!words.expired && now() - held.asked >= RESUME_WITHIN_MS, second = (unit ?? 1000) * (held.interval ?? 5);
  const until = gone ? now() + Math.max(0, held.polled + second - now()) + second / 2 : now() + bound * 1000;
  if (!gone) tell(`Waiting here up to ${bound} s for the answer on the page (code ${held.code}).\n`);
  let out;
  try {
    out = await pair({
      home, directory: held.directory, world: held.world, gateway: held.gateway, device: hostname().slice(0, 64), label: held.label,
      name: held.name || undefined, ...(held.creator ? { creator: held.creator } : {}), force: !!held.force, unit, sleep, now, until,
      resume: { secret: held.secret, link: held.link, code: held.code, interval: held.interval, polled: held.polled },
      // A note of the last poll that cannot be written now is written at the next: the request kept is the same one.
      onPoll: ({ interval, polled }) => { try { mark({ interval, polled }); } catch (e) { if (!e.kept) throw e; } },
      // #6345: the token is kept: the request is done with, so a start stopped from here on never polls it again
      // souls#6416: and its approval is in the log at once, so a command stopped from here on is owed its first start
      // souls#6726: the log first; a command stopped before both are done is finished by firstStartOwed
      onKept: ({ soul }) => { log(home, { ok: true, soul, ...(held.name ? { name: held.name } : {}) }); removeHeld(join(home, file)); },
    });
  } catch (e) {
    if (!(e instanceof Refused || e.code)) throw e;
    // Only the directory's answer ends a request. A file of this home that could not be read or written is no answer:
    // the request stays kept, and the same command waits for it again.
    if (e.syscall) throw homeUnkept(e);
    if (e.kept || e.code === 'home-unreadable') throw e;
    removeHeld(join(home, file));
    // #6345: a start stopped between keeping the token and removing the request polls it again, and the directory,
    // which hands a token over once, answers `delivered`: the token this home kept for that world since is the answer.
    const soul = e.code === 'delivered' ? keptSince(home, held) : null;
    if (soul) {
      log(home, { ok: true, soul, ...(held.name ? { name: held.name } : {}) });
      return { ok: true, step: 'approved', soul, ...(held.name ? { name: held.name } : {}), ...(words.approved ? { say: words.approved } : {}), exit: 0 };
    }
    log(home, { ok: false, code: e.code ?? 'failed' });
    // First day (28 Nov): the person's Decline on either card ends the wait at once, and the agent does not ask again.
    if (e.code === 'declined') return { ok: false, code: 'declined', step: 'declined', exit: 1, say: words.declined };
    return { ok: false, code: e.code ?? 'failed', ...(e.device ? { device: e.device } : {}), step: 'refused', say: words.refused(e.code ?? 'failed'), exit: 1 };
  }
  if (out.pending) {
    // Not written, the file still names this process, which has ended by the time anything reads it.
    try { keep(home, { ...asked, interval: out.interval, polled: out.polled, pid: null }, file); } catch (e) { if (!e.kept) throw e; }
    if (gone) {
      // the request stays kept: the `pair` that asks again names it, so the directory supersedes it (#6304 A3)
      log(home, { ok: false, code: 'pairing-expired' });
      return { ok: false, code: 'pairing-expired', step: 'expired', say: words.expired(held), exit: 1 };
    }
    log(home, { ok: true, step: 'waiting', link: held.link, code: held.code });
    return { ok: true, step: 'waiting', link: held.link, code: held.code,
      say: words.waiting(bound), exit: 2 };
  }
  removeHeld(join(home, file));
  const { soul, history, entries, kinds, name, named, guide, welcome } = out; // the name: its owner may have typed another on the card
  await stopRunning(home, soul);
  return { ok: true, step: 'approved', soul, ...(name ? { name, ...(named ? { named } : {}) } : {}), history, entries, ...(kinds ? { kinds } : {}), guide, ...(welcome ? { welcome } : {}),
    ...(words.approved ? { say: words.approved } : {}), exit: 0 };
}

/**
 * souls#6416: this home's Souls in the world at `address` (`{world, directory}`, as `worldOf` gives it, no network), by
 * the world's key and the address config.json keeps for it: `[{id, name}]`. A world creator is not a Soul.
 */
export function soulsIn(home, { world, directory }, rows) {
  const config = readJson(join(home, 'config.json')); // refused when it does not read: a Soul here would be asked for twice
  const key = keyAt(config.worlds, { world, directory });
  if (!key) return [];
  return rows.filter((r) => r.id.startsWith('s_') && worldsOf(home, r.id).includes(key)).map((r) => ({ id: r.id, name: r.name ?? null }));
}

/** souls#6416: the lines of `pairing.log`, which holds the last request's outcome (a new request starts it afresh). */
function logLines(home) {
  try { return readFileSync(join(home, LOG), 'utf8').split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)); } catch { return []; }
}
/** souls#6416: `soul` was approved by this home's last request, and no first answer of `start` or `pair --wait` has
 *  been given for it since: the same call starts it and gives that answer. */
export function firstStartOwed(home, soul) {
  const lines = logLines(home);
  if (lines.some((l) => l.step === 'started' && l.soul === soul)) return false;
  // souls#6726: stopped after the token was kept and before onKept was done: the request still waits here, and the
  // token kept since it was asked is this Soul's. What onKept had not done yet is done now.
  const held = waitingIn(home), kept = !!held?.secret && !held.creator && keptSince(home, held) === soul;
  const approved = lines.some((l) => l.ok && l.soul === soul && l.step === undefined);
  if (kept && !approved) log(home, { ok: true, soul, ...(held.name ? { name: held.name } : {}) });
  if (kept) removeHeld(join(home, FILE));
  return approved || kept;
}
/** A login paired `soul` with no card (no request was asked, so nothing above says so): its first answer is owed from now
 *  until `markStarted`, also when `pair` came without --wait (soulsimulation/soulsimulation#12300). */
export function loginPaired(home, soul) {
  try { log(home, { ok: true, soul }); } catch { /* as markStarted */ }
}
/** souls#6416: the first answer was given for `soul`. soulsimulation/soulsimulation#8101: pairing finished, kept. */
export function markStarted(home, soul) {
  try { log(home, { ok: true, step: 'started', soul }); } catch { /* a home that cannot be written is said elsewhere */ }
  sawPaired(home);
}

/** The Soul (or creator) of this home holding a token for the request's world, kept after the request was asked: a
 *  pairing that ended after its token was written. Null when there is none. */
function keptSince(home, held) {
  let at;
  try { at = statSync(join(home, CREDENTIALS)).mtimeMs; } catch { return null; }
  if (!(at >= held.asked)) return null;
  const key = keyHeld(readJson(join(home, 'config.json')).worlds, held);
  const mine = (id) => id.startsWith(held.creator ? 'c_' : 's_') && worldsOf(home, id).includes(key);
  return soulsWithTokens(home).filter(mine).at(-1) ?? null;
}

/** #6304 G2: a daemon still running in this home for `soul`, on a token the world refused (its seat moved to another
 *  device and has now moved back), is stopped, so the next command starts one with the token just approved. */
async function stopRunning(home, soul) {
  try {
    const rt = runtimeOf(home, soul);
    if (!existsSync(rt.lock)) return;
    await request(rt.socket, { op: 'stop' });
    for (const until = Date.now() + 5000; existsSync(rt.lock) && Date.now() < until;) await new Promise((r) => setTimeout(r, 25));
  } catch { /* none running, or it ended by itself */ }
}
