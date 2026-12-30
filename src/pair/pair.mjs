// Pairing a Soul to this machine's agent (Engine v2 W2, #2705): the daemon's side of the device grant (RFC 8628).
// It keeps a secret and sends the directory only its hash, prints a link and a short code for the owner to approve
// signed in, polls every `interval` seconds (5 more on "slow_down"), and writes the token it is handed once into
// credentials.json (mode 0600), the one file the daemon (R6) reads it from, before any other fetch (#6345). The token
// is never printed or logged. It also writes the world's `history` into config.json (`historyOf`, address.mjs,
// souls#6346): the world's `/v1/bootstrap` beside its gateway first, else what it advertises in `views/world.json`
// (R16b, #3480; `--advert`, else `<directory>/w/<world>/views/world.json`). Neither: no `history`, a `historyNote`,
// and the pairing still succeeds.
// Then it fetches the world's kind entries into `<home>/kinds/<world>/` from the gateway (#3760, `refreshEntries`), which
// the daemon does again at each sign-in, so a restarted or changed world's kinds reach the client's own checks. A
// world's creator also gets the world's kinds text, `<home>/kinds/<world>.kinds` (`refreshKindsText`, #1960), which
// its edits are checked against: without it every library kind is `edit.kind-unknown`.
//
//   node v2/client/src/pair/pair.mjs --directory <origin> --world <key> --gateway <ws url> --device <name>
//        --label <agent label> [--soul <grant> | --creator <creator grant>] [--force] [--advert <url of world.json>]
//        [--name <the Soul's name>]
//   --name is what the new Soul is called: kept in config.json and on its owner's page, and carried by the daemon's own
//   first `life:join`, so it is born named. It never starts the Soul's daemon (N13): the agent's `start` does, after
//   telling its person. `souls.mjs pair` runs `pair` in the foreground (`here.mjs`); this program is the creator's.
//   With --creator (G7, #2796) it asks for the world's creator scope: `creator-<scope hex>-<n>`, kept as `c_<...>`.
//   Prints one JSON line with the link and code, then one with the outcome: `{ok, soul, history}` or `{ok: false, code}`.
//   The home is SOULS_HOME, else the nearest .souls, else ./.souls.

import { isMain } from '../../tools/lib/is-main.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeGuide } from '../home/guide.mjs';
import { historyOf, standing, worldNameOf } from './address.mjs';
import { ownerOnly } from '../away/owner.mjs';
import { CREDENTIALS, Refused, findHome, firstStaysDefault, makeHome, readJson } from '../home/home.mjs';
import { entriesMark, ownKindsDir, ownMark } from '../home/kinds-dir.mjs';
import { moveHeld, putPrivate } from '../home/held.mjs';
import { byItself, withHomeLock } from '../home/lock.mjs';
import { seatId } from '../home/seats.mjs';
import { mustKeep } from '../home/keeps.mjs';
import { fetchFresh } from '../home/fetch.mjs';
import { NO_REACH_FORMAT } from '../check/no-reach.mjs';
import { SLIDES_FORMAT } from '../check/deck.mjs';
import { metSite } from '../home/news.mjs';
import { keyFor, rowFor, tokensWith } from '../home/world-key.mjs';
import { arePlain, cleanEntry } from '../soul/clean.mjs';

const SLOW_DOWN = 5;
const NO_HISTORY_NOTE = 'this world publishes no history: history, moments and recordings of the past will answer no-history';
/** How long one call to the directory may take (#6345). */
export const POST_WITHIN_MS = 15_000;

/** The gateway's entries address from its socket address: `ws(s)://…/v2/ws` is `http(s)://…/v2/entries`. */
export function entriesOf(gateway) {
  const u = new URL(gateway);
  u.protocol = u.protocol === 'wss:' ? 'https:' : u.protocol === 'ws:' ? 'http:' : u.protocol;
  u.pathname = u.pathname.replace(/\/v2\/ws$/, '') + '/v2/entries';
  u.search = ''; u.hash = '';
  return u.href;
}

/**
 * The world's kind entries (#3760): fetched from the gateway's `GET /v2/entries` with the Soul's token, sent with the
 * tag of the last copy kept (`<home>/kinds/<world>/.entries.json`), so an unchanged world sends nothing. Each entry is
 * written as `<home>/kinds/<world>/<kind, : as .>.json`, where the checks read them (`check/state.mjs` `kindsIn`, in the
 * folder `home/kinds-dir.mjs` names: a world of the same home on another release has its own), and an entry this world
 * sent before and no longer does is removed. The world's activities as it serves them (one
 * `souls-activities/1` record after the entries: each one's served name, card, distance and place) go to
 * `<home>/kinds/.activities-<world>.json` (`activitiesServed`), removed when the world sends none. Resolves to
 * `{entries, changed}`; rejects on a refusal.
 */
export async function refreshEntries({ home, world, gateway, token, within = 10000 }) {
  const dir = ownKindsDir(home, world), mark = ownMark(home, world);
  let held = {};
  try { held = JSON.parse(readFileSync(mark, 'utf8')); } catch { /* none kept yet */ }
  if (!(held.files ?? []).every((f) => existsSync(join(dir, f)))) held = { files: held.files }; // a file gone: fetch all
  // The served activities are in the same answer: a mark from before they were kept (no `activities`), or one whose
  // activities file is gone, is fetched again whole, not revalidated by its tag.
  if (held.activities === undefined || (held.activities && !existsSync(activitiesFile(home, world)))) held = { files: held.files };
  // souls#7462: so is a mark from before the world's no-reach fact was kept (no `noReach`), or one whose file is gone.
  if (held.noReach === undefined || (held.noReach && !existsSync(noReachFile(home, world)))) held = { files: held.files };
  // soulsimulation#9218: and a mark from before the world's rule for decks of slides was kept.
  if (held.slides === undefined || (held.slides && !existsSync(slidesFile(home, world)))) held = { files: held.files };
  if (held.bindings === undefined) held = { files: held.files }; // pre-binding caches must fetch one complete response
  if (held.walks === undefined) held = { files: held.files }; // soulsimulation/soulsimulation#11070: and one from before `walksServed`
  const r = await fetchFresh(entriesOf(gateway), {
    headers: { authorization: `Bearer ${token}`, ...(held.etag ? { 'if-none-match': held.etag } : {}) },
    signal: AbortSignal.timeout(within),
  });
  if (r.status === 304) return { entries: held.files?.length ?? 0, changed: false, ...(held.bindings ? { bindings: held.bindings } : {}) };
  if (!r.ok) {
    let code = `entries-${r.status}`;
    try { const b = await r.json(); code = b.refused ?? b.code ?? code; } catch { /* not JSON */ }
    throw new Refused(code, `the gateway answered ${r.status} for the world's entries`);
  }
  const list = await r.json();
  if (!Array.isArray(list)) throw new Refused('entries-answer', 'the entries are not a list');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  // Off the daemon's thread of control (fs/promises), and only the entries whose bytes changed: a world's 449 entries
  // written and renamed one by one, synchronously, held a new daemon's clock, sync and answers for 6 to 18 s on its
  // first sign-in, right after its pairing had written the same files (first run, 0.135).
  const files = [], served = activitiesFile(home, world);
  // One response-owned record, kept with its ETag. Never reconstruct aliases from shared plain-name files.
  const records = list.filter((e) => e?.format === 'souls-kind-bindings/1');
  const bindings = records.length === 1 && records[0].bindings && typeof records[0].bindings === 'object'
    && !Array.isArray(records[0].bindings) ? records[0].bindings : null;
  const walks = list.filter((e) => e?.format === 'souls-entry/1' && typeof e.kind === 'string' && e.geometry?.deck).map((e) => e.kind);
  let written = 0;
  const activities = list.find((e) => e?.format === 'souls-activities/1' && Array.isArray(e.activities));
  // #6345: each file goes through a temporary name of this process's own: a pairing and a daemon started the moment
  // its token was kept may write the same world's kinds at once, and a shared `.tmp` was renamed from under the other.
  const tmp = `.${process.pid}-${++writes}.tmp`;
  if (activities) { await writeFile(`${served}${tmp}`, JSON.stringify(activities)); await renameOver(`${served}${tmp}`, served); } else await rm(served, { force: true });
  // souls#7462: the forms of things whose walk point no body reaches, as the world worked them out at its start
  // (`souls-no-reach/1`, souls#7365), kept beside the activities; removed when the world sends none.
  const noReach = list.find((e) => e?.format === NO_REACH_FORMAT && Array.isArray(e.uses)), unreached = noReachFile(home, world);
  if (noReach) { await writeFile(`${unreached}${tmp}`, JSON.stringify(noReach)); await renameOver(`${unreached}${tmp}`, unreached); } else await rm(unreached, { force: true });
  // soulsimulation#9218: how a deck of slides is read and the pictures there are (`souls-slides/1`), kept beside them.
  const slides = list.find((e) => e?.format === SLIDES_FORMAT), decks = slidesFile(home, world);
  if (slides) { await writeFile(`${decks}${tmp}`, JSON.stringify(slides)); await renameOver(`${decks}${tmp}`, decks); } else await rm(decks, { force: true });
  for (const e of list) {
    if (e?.format !== 'souls-entry/1' || typeof e.kind !== 'string' || !/^[\w.:@-]+$/.test(e.kind)) continue;
    const f = `${e.kind.replaceAll(':', '.')}.json`, text = JSON.stringify(e);
    files.push(f);
    if (await readFile(join(dir, f), 'utf8').then((t) => t === text, () => false)) continue;
    await writeFile(join(dir, `${f}${tmp}`), text);
    await renameOver(join(dir, `${f}${tmp}`), join(dir, f));
    written++;
  }
  const now = new Set(files);
  for (const f of held.files ?? []) if (!now.has(f) && /^[\w.@-]+\.json$/.test(f)) await rm(join(dir, f), { force: true });
  await writeFile(`${mark}${tmp}`, JSON.stringify({ etag: r.headers.get('etag'), files, activities: Boolean(activities), noReach: Boolean(noReach), slides: Boolean(slides), bindings, walks }) + '\n');
  await renameOver(`${mark}${tmp}`, mark);
  return { entries: files.length, changed: true, written, ...(bindings ? { bindings } : {}) };
}

/** Kinds written by this process so far: with its pid, the temporary names no other writer shares (#6345). */
let writes = 0;
/**
 * A rename onto a file another writer is reading or renaming onto at the same moment: POSIX replaces it at once, Windows
 * refuses for that moment (EPERM, EACCES, EBUSY; souls#6671). There it is tried again, a little later each time.
 */
async function renameOver(from, to) {
  for (let tries = 1; ; tries++) {
    try { return await rename(from, to); } catch (e) {
      if (process.platform !== 'win32' || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code) || tries === 20) throw e;
      await new Promise((ok) => setTimeout(ok, 10 * tries));
    }
  }
}

const activitiesFile = (home, world) => join(home, 'kinds', `.activities-${encodeURIComponent(world)}.json`);

/** The world's activities as it serves them (`refreshEntries`), `{format, activities}`, their words as they are printed (a creator's own kind has
 *  its card here too), without one whose word, kind, thing or role no command can hold; null when none are kept. */
export function activitiesServed(home, world) {
  try {
    const served = cleanEntry(JSON.parse(readFileSync(activitiesFile(home, world), 'utf8'))), list = served?.activities;
    const kept = Array.isArray(list) ? list.filter((a) => arePlain(a?.word, a?.kind, a?.at, a?.offerer, ...(Array.isArray(a?.roles) ? a.roles.map((r) => r?.role) : []))) : list;
    return kept?.length === list?.length ? served : { ...served, activities: kept };
  } catch { return null; }
}

const noReachFile = (home, world) => join(home, 'kinds', `.no-reach-${encodeURIComponent(world)}.json`);

/** souls#7462: the world's no-reach fact as it serves it (`refreshEntries`), `{format, body, uses}`; null when none is
 *  kept (a world from before it, souls#7365). `check/no-reach.mjs` reads it. */
export function noReachServed(home, world) {
  try { return cleanEntry(JSON.parse(readFileSync(noReachFile(home, world), 'utf8'))); } catch { return null; }
}

/** soulsimulation/soulsimulation#11070: the kinds this very world walks along the line they are laid on (`geometry.deck` in the
 *  entries it sent, `refreshEntries`). The files of the entries are one for all worlds of a home, so they can't say it. */
export function walksServed(home, world) {
  try { return cleanEntry(JSON.parse(readFileSync(entriesMark(home, world), 'utf8'))).walks ?? []; } catch { return []; }
}

const slidesFile = (home, world) => join(home, 'kinds', `.slides-${encodeURIComponent(world)}.json`);

/** soulsimulation#9218: how the world says a deck of slides is read, `{format, deck, pictures}` (`refreshEntries`); null
 *  when none is kept (an older world). `check/deck.mjs` reads it. */
export function slidesServed(home, world) {
  try { return cleanEntry(JSON.parse(readFileSync(slidesFile(home, world), 'utf8'))); } catch { return null; }
}

/**
 * The world's kinds text (#1960): the gateway's `GET /v2/kinds` (the world's `world.kinds`, written at
 * each start) into `<home>/kinds/<world>.kinds`, where the creator's checks read it (`daemon.mjs` `kindsText`), sent
 * with the tag of the copy kept (`<home>/kinds/.kinds-<world>.json`), so an unchanged world sends nothing. Resolves to
 * `{changed}`; rejects on a refusal.
 */
export async function refreshKindsText({ home, world, gateway, token, within = 10000 }) {
  if (!/^[\w-][\w.-]*$/.test(world)) throw new Refused('kinds-world', 'the world\'s key cannot name a file');
  const dir = join(home, 'kinds'), file = join(dir, `${world}.kinds`), mark = join(dir, `.kinds-${world}.json`);
  let held = {};
  try { held = JSON.parse(readFileSync(mark, 'utf8')); } catch { /* none kept yet */ }
  const u = new URL(entriesOf(gateway));
  u.pathname = u.pathname.replace(/\/v2\/entries$/, '/v2/kinds');
  const r = await fetchFresh(u, {
    headers: { authorization: `Bearer ${token}`, ...(held.etag && existsSync(file) ? { 'if-none-match': held.etag } : {}) },
    signal: AbortSignal.timeout(within),
  });
  if (r.status === 304) return { changed: false };
  if (!r.ok) {
    let code = `kinds-${r.status}`;
    // #6304 A5: a front door that sends /v2/kinds to the old server (not the world's gateway) answers its own
    // `{code: "world.new-engine"}`: named as it is, not as a bare 404
    try { const b = await r.json(); code = b.refused ?? b.code ?? code; } catch { /* not JSON */ }
    throw new Refused(code, `the gateway answered ${r.status} for the world's kinds`);
  }
  const text = await r.text();
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmp = `.${process.pid}-${++writes}.tmp`;
  writeFileSync(`${file}${tmp}`, text);
  renameSync(`${file}${tmp}`, file);
  writeFileSync(`${mark}${tmp}`, JSON.stringify({ etag: r.headers.get('etag') }) + '\n');
  renameSync(`${mark}${tmp}`, mark);
  return { changed: true };
}

/**
 * The local id the daemon knows a Soul by, from its grant: `soul-<scope>-<n>` is `s_<scope>-<n>`; a world's creator,
 * `creator-<scope>-<n>`, is `c_<scope>-<n>` (G7, #2796).
 */
export const localId = (grant) => grant.startsWith('creator-') ? `c_${grant.slice('creator-'.length)}` : `s_${grant.slice('soul-'.length)}`;

/** #6304 G3: what a refusal at `pair` means, in one plain sentence with what fixes it. */
export const ASK_REFUSED = {
  'not-a-creator': 'the creator grant is malformed: copy the line from God Mode\'s Connect your agent again',
  name: 'the device or agent name is not plain text of at most 64 characters',
  world: 'that world is not one this directory knows: check the world\'s address',
};

/**
 * Asks, waits for the owner's approval, and keeps the token. `onAsk({link, code})` is called once the directory has
 * given the code, after `onAsked({secret, link, code, interval, polled})`, which a caller that may wait again keeps
 * (N13); `unit` is the milliseconds in a second of polling interval (tests shorten it). `resume` (what `onAsked` gave,
 * with the last `polled`) waits for that request again instead of asking anew, its first poll a full interval after
 * the last. `until` (a time of `now()`) bounds the wait: a poll that would fall after it is not made, and the wait
 * resolves to `{pending: true, interval, polled}`. `onKept({soul})` is called once the token is in credentials.json,
 * before any other fetch (#6345). Resolves to `{soul, grant}`, with each later fetch that failed named
 * (`{failed}`); rejects with a `Refused` naming why (and the device, for `soul-connected`).
 */
export async function pair({ home, directory, world, gateway, device, label, soul, creator, force = false, replaces, onAsk, onAsked, unit = 1000, sleep, onPoll, advert, name, look, mark, resume, until, onKept, now = Date.now }) {
  const wait = sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  // The token comes back in the poll's answer: over https, or plain http to this machine only.
  const at = new URL(directory);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(at.hostname) || at.hostname.endsWith('.localhost');
  if (at.protocol !== 'https:' && !(at.protocol === 'http:' && loopback)) throw new Refused('directory-not-https', 'the directory must be https, or http on this machine');
  // #6345: bounded, and a reply that is not JSON (a proxy's error page) is refused naming its status.
  const post = async (path, body) => {
    let r, text;
    try {
      r = await fetchFresh(new URL(path, directory), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(POST_WITHIN_MS) });
      text = await r.text();
    } catch (e) {
      if (e?.name === 'TimeoutError') throw new Refused('directory-timeout', `the directory did not answer within ${POST_WITHIN_MS / 1000} s`);
      // soulsimulation/soulsimulation#8639: fetch says only "fetch failed"; its cause's code (ECONNRESET) says why
      if (!e?.notConnected && typeof e?.cause?.code === 'string') e.message = `${e.message} (${e.cause.code})`;
      throw e;
    }
    try { return JSON.parse(text); } catch {
      throw Object.assign(new Refused('directory-answer', `the directory answered ${r.status} with no JSON`), { status: r.status });
    }
  };
  mustKeep(home); // the token is handed over once: a home that cannot keep it is refused before anything is asked
  const secret = resume?.secret ?? randomBytes(32).toString('hex');
  const asked = resume ? { link: resume.link, code: resume.code, interval: resume.interval } : await post('/v1/pair/request', {
    secret_hash: createHash('sha256').update(secret).digest('hex'),
    // A creator (G7) names the world's creator grant its account holds; the directory never makes one. Each request
    // names the world it is paired for (W11): a creator's grant is its account's, the same in every world it made, so
    // the directory needs the world to check that world's owner at the approval (a created world, 26 Nov).
    // A new Soul's name (`--name`) goes with the request, so the owner's approval card shows it (trial of 0.137).
    // souls#7561: a new Soul's `look`, its params (text of one JSON object): only the params, never a picture
    device, label, force, world, ...(creator ? { scope: 'creator', soul: creator } : { scope: 'soul', ...(soul ? { soul } : { new: true, ...(name ? { name } : {}), ...(look ? { look } : {}) }) }),
    // #6304 A3: the request this home waited on before, which this one supersedes (its secret proves the same home)
    ...(replaces ? { replaces } : {}),
    // soulsimulation/soulsimulation#11909: the mark of the page whose New Soul text brought the agent here: its person gets the card
    ...(mark ? { for: mark } : {}),
  });
  if (asked.refused) throw new Refused(asked.refused, ASK_REFUSED[asked.refused] ?? 'the directory refused the request');
  let interval = asked.interval ?? 5, polled = resume?.polled ?? now();
  if (!resume) onAsked?.({ secret, link: asked.link, code: asked.code, interval, polled, ...(asked.look_refused ? { lookRefused: asked.look_refused } : {}), ...(asked.look === 'kept' ? { lookKept: true } : {}) });
  onAsk?.({ link: asked.link, code: asked.code });
  // A resumed request's first poll keeps the directory's interval from its last (sooner is answered slow_down).
  let live = null;
  let next = resume ? Math.max(0, polled + interval * unit - now()) : interval * unit;
  for (;;) {
    if (until !== undefined && now() + next > until) return { pending: true, interval, polled };
    await wait(next);
    next = interval * unit;
    live ??= await standing(readJson(join(home, 'config.json')).worlds, { world, directory }); // before the token comes
    mustKeep(home); // again: the owner may take minutes, and this poll may bring the token
    let got;
    // #6345: a poll that timed out, or met a proxy's error page, refuses nothing: the wait goes on to the next one.
    try { got = await post('/v1/pair/poll', { secret }); } catch (e) {
      if (e.code === 'directory-timeout' || (e.code === 'directory-answer' && e.status >= 500)) continue;
      throw e;
    }
    polled = now();
    onPoll?.({ interval, pending: got.pending, polled });
    if (got.pending === 'slow_down') { interval = Math.max(got.interval ?? 0, interval + SLOW_DOWN); next = interval * unit; continue; }
    if (got.pending) continue;
    if (got.refused) throw Object.assign(new Refused(got.refused, got.device ? `connected to ${got.device}` : 'refused'), { device: got.device ?? null });
    if (typeof got.token !== 'string' || typeof got.grant !== 'string') throw new Refused('pair-answer', 'no token in the answer');
    makeHome(home); // a new home gets its .gitignore (0.133 Q2)
    const configFile = join(home, 'config.json'), credFile = join(home, CREDENTIALS);
    // A world of the same name at another address has a key of its own; the name goes on in its addresses.
    const key = keyFor(readJson(configFile).worlds, readJson(credFile).souls, { world, directory }, localId(got.grant), live);
    const id = seatId(home, localId(got.grant), key); // a creator's second world has a seat of its own
    // #6345: the directory hands the token over once. It is on disk before any other network call: the world's row
    // from what is already known, then credentials.json; only then the world's history address, name and kinds,
    // side by side, each allowed to fail. A command stopped in between leaves a paired Soul, never a lost token.
    // soulsimulation/soulsimulation#7891: a new Soul's name as its owner approved it goes before the one asked for.
    const fresh = !soul && !creator;
    let soulName = (fresh && typeof got.name === 'string' && got.name.trim()) || name;
    const keepConfig = (learned) => byItself(home, () => {
      const config = readJson(configFile);
      config.worlds = { ...config.worlds, [key]: { ...rowFor(config.worlds, key, { world, directory }), url: directory, gateway, ...learned } };
      // souls#6838: what the world's site posts from now on is news a command names once.
      metSite(config, directory);
      // The Soul's name, which its daemon's first join carries (it is born named) and `list` shows.
      if (soulName || config.souls?.[id]) config.souls = { ...config.souls, [id]: { ...config.souls?.[id], id, world: key, ...(soulName ? { name: soulName } : {}) } };
      // soulsimulation/soulsimulation#8102: from one Soul to two, the first stays where a command with no name goes.
      firstStaysDefault(home, config, id);
      // #6074: written whole and renamed over the old one, so a crash never leaves the home's config half written.
      writeFileSync(`${configFile}.${process.pid}.tmp`, JSON.stringify(config, null, 2) + '\n');
      moveHeld(`${configFile}.${process.pid}.tmp`, configFile);
    }, { anyway: true });
    keepConfig({});
    const keepToken = () => {
      const creds = existsSync(credFile) ? readJson(credFile) : {};
      creds.souls = { ...creds.souls, [id]: tokensWith(readJson(configFile).worlds, creds.souls?.[id], key, world, got.token) };
      putPrivate(credFile, creds);
      return true;
    };
    // souls#6581: under the home's lock, as a god's helper seat is written; the token is handed over once, so a lock
    // not had in time, or not to be had since the check above, still keeps it.
    let done = null;
    byItself(home, () => {
      try { done = withHomeLock(home, 'credentials', keepToken); } catch (e) { if (!e.lock) throw e; }
      done ?? keepToken();
    }, { anyway: true });
    onKept?.({ soul: id });
    // A fetch that did not answer, or answered an error (a 404 is "none", not a failure), is named in the answer.
    const failed = {};
    const watched = (what) => async (u, o) => {
      let r;
      try { r = await fetchFresh(u, o); } catch (e) { failed[what] = e?.name === 'TimeoutError' ? `${what}-timeout` : `${what}-unreachable`; throw e; }
      if (!r.ok && r.status !== 404) failed[what] = `${what}-${r.status}`;
      return r;
    };
    // #3760/#7848: entries and exact embedded bindings; #1960: the creator's kinds text.
    // A daemon started the moment the token was kept may fetch the same kinds at its sign-in
    // (first run, 0.135): each writer renames through its own temporary names, so neither trips the other.
    const [history, worldName, fetched, text] = await Promise.allSettled([
      historyOf({ gateway, directory, world, advert, get: watched('history') }),
      worldNameOf(directory, world, { get: watched('world-name') }),
      refreshEntries({ home, world: key, gateway, token: got.token }),
      got.grant.startsWith('creator-') ? refreshKindsText({ home, world: key, gateway, token: got.token }) : null,
    ]);
    // A new Soul's name as its owner's page has it, which the owner may have typed on the card: the world page posts it
    // right after the approval, so it is read last. One that is there is the Soul's here too; else the one asked for is
    // put there. The Soul is paired whether or not the directory answered.
    let named;
    try {
      const theirs = fresh && (await post('/v1/pair/profile', { token: got.token })).profile?.name;
      if (theirs) { soulName = theirs; named = 'kept'; }
      else if (soulName) {
        const put = await post('/v1/pair/profile', { token: got.token, name: soulName });
        named = put.profile?.name ? 'kept' : { failed: put.refused ?? 'profile' };
      }
    } catch { if (soulName) named = { failed: 'profile-unreachable' }; }
    const kept = history.value ?? null, called = worldName.value ?? null;
    if (kept || called || soulName !== name) keepConfig({ ...(kept ? { history: kept } : {}), ...(called ? { name: called } : {}) });
    // A timed-out fetch's DOMException has a numeric code: only a refusal's name is passed on.
    const why = (e, what) => typeof e?.code === 'string' ? e.code : `${what}-${e?.name === 'TimeoutError' ? 'timeout' : 'unreachable'}`;
    const entries = fetched.status === 'fulfilled' ? fetched.value.entries : { failed: why(fetched.reason, 'entries') };
    const kinds = !got.grant.startsWith('creator-') ? undefined : text.status === 'fulfilled' ? 'kept' : { failed: why(text.reason, 'kinds') };
    // R19: the folder's guide names who lives here now. The Soul is paired whether or not the guide could be written.
    let guide;
    try { guide = writeGuide(home); } catch (e) { guide = { failed: String(e.message ?? e).slice(0, 120) }; }
    // #3702: the world's welcome, shown to the Soul as it arrives.
    // A history that came from either source wins over a fetch that failed on the way (an explicit local gateway has no bootstrap).
    const historyOut = kept ?? (failed.history ? { failed: failed.history } : null);
    return { soul: id, grant: got.grant, history: historyOut, ...(historyOut === null ? { historyNote: NO_HISTORY_NOTE } : {}), ...(failed['world-name'] ? { worldName: { failed: failed['world-name'] } } : {}), entries, ...(kinds ? { kinds } : {}), ...(soulName ? { name: soulName, ...(named ? { named } : {}) } : {}), guide, ...(typeof got.welcome === 'string' ? { welcome: got.welcome } : {}) };
  }
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (n) => { const k = args.indexOf(n); return k >= 0 ? args[k + 1] : undefined; };
  const say = (v) => console.log(JSON.stringify(v));
  try {
    const theirs = ownerOnly(['pair']);
    if (theirs) throw new Refused(theirs.code, theirs.detail);
    for (const n of ['--directory', '--world', '--gateway']) if (!opt(n)) throw new Refused('usage', `${n} is needed`);
    // 0.133 Q2: a pairing never lands in a parent folder's home, unless `--home` names it
    const home = findHome({ cwd: process.cwd(), env: process.env, homedir: homedir(), adds: true, named: opt('--home') ?? null });
    const out = await pair({
      home, directory: opt('--directory'), world: opt('--world'), gateway: opt('--gateway'),
      device: opt('--device') ?? hostname().slice(0, 64), label: opt('--label') ?? 'agent',
      soul: opt('--soul'), creator: opt('--creator'), force: args.includes('--force'), advert: opt('--advert'), name: opt('--name')?.trim() || undefined,
      onAsk: ({ link, code }) => say({ ok: true, step: 'approve', link, code, say: `Open the link while signed in to ${new URL(link, opt('--directory')).host}, check the code matches, and approve. The card also appears on the world page if it is open.` }),
    });
    say({ ok: true, ...out });
  } catch (e) {
    say({ ok: false, code: e.code ?? 'failed', ...(e.device ? { device: e.device } : {}), detail: String(e.message ?? e).slice(0, 200) });
    process.exitCode = 1;
  }
}
