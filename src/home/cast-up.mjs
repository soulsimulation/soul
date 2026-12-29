// K60 (soulsimulation/soulsimulation#6212; docs/design/multi-soul-director.md section 10): `cast up`, a whole cast from one
// small file, so a staged world, a test or a new owner gets five ready Souls from one command instead of twenty.
//
//   cast up <cast.json | picnic | workshop> [--world <world url>] [--owner <test person>] [--no-listener]
//
// The file (`souls-cast/1`; a model can write it):
//   { "world": "<world url>", "story": "<a line or two for the director's notes>",
//     "souls": [ { "name": "Mira", "character": "<one paragraph>", "body": "<body preset>" },
//                { "name": "Bo", "character": "...", "look": "punk" }, ... ] }
// A Soul may have a body (`wear`, a preset of the world's catalogue) or a look (`look set`, a preset or params). With
// neither it stands as it was born, in the varied look the page draws from its id: nothing is set (#10892). Two
// example casts ship here (`picnic`, `workshop`), each Soul a different body; they name no world, so `--world` does.
//
// For each Soul, in order (pairing several at once trips nothing, and the home's files are written by one at a time):
// a Soul of that name already paired in that world is kept (no new pairing; a look or body it wears untouched); else it is
// paired: with the computer's login (`login`: the account pairs it at once, no code), or, on a world served on this
// computer (loopback), by the local world's own pairing, approved by its test person (`--owner`, else the file's
// `owner`, else "owner"). It joins (its client starts), takes its body or look (a new Soul; and one an earlier run of
// this file made and left undressed, for it ended early or the body was refused, soulsimulation#11007), and gets a
// `SOUL.md` (its name and character) where none exists. The cast is written into `director/NOTES.md` when that file is
// not there. Nothing of the owner's is overwritten: a second run keeps every Soul, what it wears, every SOUL.md and the notes.
// A name taken from this computer or its account (its user, its host, the device's or an account's name) is refused
// before anything is done. A body the world does not have is refused by the world, once the Soul is there: the answer
// then lists the world's bodies: with the file corrected, a second run dresses that Soul. On any other world (soul.game) it never pairs without
// a login the owner made: it asks for that one login, prints what the owner must approve once, and a later run waits
// for that approval and goes on.
//
// soulsimulation#10892: an app's sandbox that keeps the client out gets the owner's one question (`ask`), for the whole cast:
// before a Soul is paired where it keeps the network or the home; else once all are paired, with no wait for each.
// `--no-listener` is their yes without the listener: kept for each Soul before its client starts.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { hostname, userInfo } from 'node:os';
import { join } from 'node:path';
import { Refused, soulRowsOf, soulsWithTokens } from './home.mjs';
import { askOf } from '../soul/clean.mjs';
import { allowAsk, askFirst, firstAsk } from '../daemon/allow-ask.mjs';
import { setListening } from '../daemon/stream-lines.mjs';
import { commandPrefix } from '../cli/help-text.mjs';
import { keyHeld } from './world-key.mjs';
import { soulDirOf } from '../memory/memory.mjs';
import { frontOf, turnRun } from '../wake/turn.mjs';
import { LOOK_PRESETS } from '../cli/request.mjs';
import { pair } from '../pair/pair.mjs';
import { pairAddress, worldOf } from '../pair/address.mjs';
import { accountPair, hasAccount, login, soulProfile } from '../account/account.mjs';
import { bodiesOf } from '../carry/body-size.mjs';
import { fetchFresh } from './fetch.mjs';
import { cleanEntry } from '../soul/clean.mjs';

export const CAST_FORMAT = 'souls-cast/1';
export const CAST_MOST = 12, NAME_MOST = 40, CHARACTER_MOST = 1200, STORY_MOST = 600;
/** How long one Soul's local pairing, its join and its dress may each take. */
export const PAIR_MS = 60_000, JOIN_MS = 45_000;
/** How long a kept Soul's client gets to say what it wears from a copy the world has just confirmed. */
export const WORN_MS = 10_000;
/** The longest the read of the world's bodies may take, and its most bytes. */
const BODIES_MS = 5_000, BODIES_MOST = 4 << 20;
/** The most bodies an answer names: the list is the world's own and may be of any length. */
export const BODIES_SHOWN = 40;
const USAGE = 'cast up <cast.json | picnic | workshop> [--world <world url>] [--owner <test person, local worlds only>] [--no-listener]';
/** What `wear` takes for a body's name. */
const BODY_NAME = /^[A-Za-z0-9_.:@-]{1,80}$/;
const SOUL_KEYS = ['name', 'character', 'body', 'look'];
const CAST_KEYS = ['format', 'world', 'owner', 'story', 'souls'];

/** The example casts: five Souls each, every Soul a different body preset of the released catalogue. */
export const EXAMPLES = {
  picnic: {
    format: CAST_FORMAT,
    story: 'Mira wants a picnic by the pond before the week is out; the others have not been asked yet.',
    souls: [
      { name: 'Mira', character: 'Mira keeps bees and speaks in short, warm lines. She plans things for other people and notices who was left out.', body: 'pip' },
      { name: 'Bo', character: 'Bo is a carpenter who would rather fix a bench than sit on one. Slow to answer, quick to help, fond of bad jokes.', body: 'kweku' },
      { name: 'Cass', character: 'Cass draws everything she sees in a small book and asks one question too many. She is new here and wants friends.', body: 'verdelis' },
      { name: 'Dov', character: 'Dov walks the same loop every evening and remembers the weather of every day. He keeps his promises, and few of them.', body: 'ada' },
      { name: 'Eli', character: 'Eli sings while working and loses track of time. Generous with food, careless with plans, good company at any hour.', body: 'nyx' },
    ],
  },
  workshop: {
    format: CAST_FORMAT,
    story: 'Five neighbours share one workshop; Juno wants to build a shelter for the market before the rain.',
    souls: [
      { name: 'Juno', character: 'Juno organises: lists, crews, a plan for the morning. Impatient with talk, patient with people who are learning.', body: 'monster' },
      { name: 'Tamsin', character: 'Tamsin is quiet and precise, measures twice and says so. She trusts tools more than promises.', body: 'ghost' },
      { name: 'Okoro', character: 'Okoro is strong, cheerful and always first to lift. He tells long stories about his grandmother\'s farm.', body: 'centaur' },
      { name: 'Wren', character: 'Wren arrived last month, carries everything twice and asks before touching anything. Brave once she has decided.', body: 'duck' },
      { name: 'Pell', character: 'Pell would rather paint the shelter than build it. Late, kind, full of ideas, and honest when an idea is bad.', body: 'kalama' },
    ],
  },
};

const fail = (code, detail) => { throw new Refused(code, detail); };
const lower = (s) => String(s ?? '').normalize('NFKC').toLowerCase().trim();
const words = (s) => lower(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * The names this computer and its account go by, lower case: its user, its host (whole, first label, and the first
 * part before a dash, with a possessive s dropped), the home's device name and its account aliases. A Soul's name is
 * a character's own, never one of these.
 */
export function machineNames({ host, user, env = {}, config = {} } = {}) {
  const out = new Set();
  const add = (s) => { const v = lower(s); if (v.length >= 2) out.add(v); };
  for (const u of [user, env.USER, env.LOGNAME, env.USERNAME]) add(u);
  if (host) {
    const h = lower(host), first = h.split('.')[0], part = first.split(/[-_\s]/)[0];
    for (const v of [h, first, part]) add(v);
    if (/^\p{L}{3,}s$/u.test(part)) add(part.slice(0, -1)); // "robins-laptop": robin
  }
  if (config.device?.name && lower(config.device.name) !== 'this computer') add(config.device.name);
  for (const alias of Object.keys(config.accounts ?? {})) if (alias !== 'main') add(alias);
  return out;
}

/** True when `name` is, or has as one of its words, a name this computer or its account goes by. */
export const takenFromMachine = (name, names) => names.has(lower(name)) || words(name).some((w) => names.has(w));

/** A cast file's text (or an example's name) as a checked cast; a refusal names the first thing wrong.
 *  `missing`: `text` is the name of a file that is not there. */
export function readCast(text, { world, missing = false } = {}) {
  let cast;
  if (Object.hasOwn(EXAMPLES, text)) cast = structuredClone(EXAMPLES[text]);
  else {
    if (missing) fail('cast-file', `there is no file ${text}, and no example of that name (${Object.keys(EXAMPLES).join(', ')})`);
    try { cast = JSON.parse(text); } catch { fail('cast-file', 'the cast file is not JSON: { "world", "souls": [{ "name", "character" }] }, with "body" or "look" where you choose one'); }
  }
  if (!cast || typeof cast !== 'object' || Array.isArray(cast)) fail('cast-file', 'the cast file holds one JSON object');
  const extra = Object.keys(cast).find((k) => !CAST_KEYS.includes(k));
  if (extra) fail('cast-file', `unknown field "${extra}" (${CAST_KEYS.join(', ')})`);
  if (cast.format !== undefined && cast.format !== CAST_FORMAT) fail('cast-file', `format is ${CAST_FORMAT}`);
  cast.world = world ?? cast.world;
  if (typeof cast.world !== 'string' || !/^https?:\/\//.test(cast.world)) fail('cast-world', 'name the world: "world" in the file, or --world <world url>');
  if (cast.owner !== undefined && (typeof cast.owner !== 'string' || !/^[A-Za-z][\w-]{0,39}$/.test(cast.owner))) fail('cast-file', 'owner is a test person\'s name: letters, digits, - or _');
  if (cast.story !== undefined && (typeof cast.story !== 'string' || cast.story.length > STORY_MOST)) fail('cast-file', `story is text of at most ${STORY_MOST} characters`);
  if (!Array.isArray(cast.souls) || !cast.souls.length || cast.souls.length > CAST_MOST) fail('cast-file', `souls is a list of 1 to ${CAST_MOST} Souls`);
  const seen = new Set();
  cast.souls.forEach((s, k) => {
    const who = typeof s?.name === 'string' && s.name.trim() ? s.name.trim() : `Soul ${k + 1}`;
    if (!s || typeof s !== 'object' || Array.isArray(s)) fail('cast-file', `${who}: each Soul is an object`);
    const odd = Object.keys(s).find((key) => !SOUL_KEYS.includes(key));
    if (odd) fail('cast-file', `${who}: unknown field "${odd}" (${SOUL_KEYS.join(', ')})`);
    if (typeof s.name !== 'string' || !s.name.trim() || [...s.name.trim()].length > NAME_MOST || /[\x00-\x1f\x7f]/.test(s.name)) fail('cast-file', `${who}: a name of 1 to ${NAME_MOST} characters`);
    s.name = s.name.trim();
    if (seen.has(lower(s.name))) fail('cast-file', `${who}: two Souls of one name`);
    seen.add(lower(s.name));
    if (typeof s.character !== 'string' || !s.character.trim() || s.character.length > CHARACTER_MOST || /\n\s*\n/.test(s.character.trim())) fail('cast-file', `${who}: character is one paragraph of at most ${CHARACTER_MOST} characters`);
    s.character = s.character.trim();
    if (s.body !== undefined && s.look !== undefined) fail('cast-file', `${who}: a body or a look, not both; with neither it keeps the look it is born with`);
    if (s.body !== undefined && (typeof s.body !== 'string' || !BODY_NAME.test(s.body))) fail('cast-file', `${who}: body is a preset's name`);
    if (s.look !== undefined && !(LOOK_PRESETS.includes(s.look) || (s.look && typeof s.look === 'object' && !Array.isArray(s.look) && Buffer.byteLength(JSON.stringify(s.look)) <= 2048))) fail('cast-file', `${who}: look is ${LOOK_PRESETS.join(', ')} or an object of look params (at most 2 KiB)`);
  });
  return cast;
}

/** `cast up`'s words: `{file, world, owner}` and `noListener` where it is said, or a refusal. */
export function castUpArgs(args) {
  const a = { file: null, world: undefined, owner: undefined };
  for (let k = 0; k < args.length; k++) {
    if (args[k] === '--world' && args[k + 1] && a.world === undefined) a.world = args[++k];
    else if (args[k] === '--owner' && args[k + 1] && a.owner === undefined) a.owner = args[++k];
    else if (args[k] === '--no-listener') a.noListener = true;
    else if (!args[k].startsWith('--') && a.file === null) a.file = args[k];
    else fail('cast-up-usage', USAGE);
  }
  if (!a.file) fail('cast-up-usage', USAGE);
  return a;
}

const loopback = (url) => { const h = new URL(url).hostname; return h === 'localhost' || h === '[::1]' || /^127\.(?:\d{1,3}\.){2}\d{1,3}$/.test(h) || h.endsWith('.localhost'); };
const textOf = (file) => { try { return readFileSync(file, 'utf8'); } catch { return null; } };
const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')) ?? {}; } catch { return {}; } };
const lookOf = (s) => (s.body ? { body: s.body } : s.look ? { look: typeof s.look === 'string' ? s.look : 'params' } : {});
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * The names of the bodies the world at `gateway` has, from the catalogue its page serves to anyone; [] when that cannot
 * be read. An older release of a body (`pip@1` beside `pip`) is left out.
 */
export async function worldBodies(gateway, get = fetchFresh) {
  try {
    const r = await get(bodiesOf(gateway), { redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(BODIES_MS) }, { most: BODIES_MOST });
    const c = r.ok ? cleanEntry(await r.json()) : null;
    if (c?.format !== 'souls/bodies/1' || !Array.isArray(c.bodies)) return [];
    const all = new Set(c.bodies.map((b) => b?.preset).filter((p) => typeof p === 'string' && BODY_NAME.test(p)));
    return [...all].filter((p) => !(p.includes('@') && all.has(p.slice(0, p.indexOf('@')))));
  } catch { return []; }
}

/** The notes' first form (`help director-notes`'s template), with the cast in it. */
export function notesText({ world, story, rows, now }) {
  const at = new Date(now).toISOString().replace(/\.\d+Z$/, 'Z');
  return `# Director notes\nWorld: ${world}   Updated: ${at}\n\n## Cast\n` +
    rows.map((r) => `- ${r.name} (${r.id}): ${r.character.split(/(?<=[.!?])\s/)[0]}; ${r.body ? `body ${r.body}` : r.look ? `look ${r.look}` : 'look as born'}`).join('\n') +
    `\n\n## Standing directions\n\n## Story so far\n${story ?? ''}\n\n## Moments\n`;
}

/** The Soul of a name that this home holds already in the world at `address`: its id, or null. */
function keptIn(home, address) {
  const config = readJson(join(home, 'config.json')), held = new Set(soulsWithTokens(home)), here = keyHeld(config.worlds, address), rows = Object.entries(soulRowsOf(home, config));
  return (name) => rows.find(([id, s]) => held.has(id) && s?.world === here && lower(s?.name) === lower(name))?.[0] ?? null;
}
/** The owner's question for a cast that a sandbox keeps: for the Souls still to be made; where all are here, the home's own. */
export function castAsk(home, cast) {
  const keptOf = keptIn(home, worldOf(cast.world)), names = cast.souls.map((s) => s.name), make = names.filter((n) => !keptOf(n));
  return make.length ? firstAsk({ home, url: cast.world, names: make }) : allowAsk(home, keptOf(names[0]));
}

/**
 * Brings a cast up in `home`. `io` holds what reaches outside: `address(url)` (the world's directory, key and
 * gateway), `pairLocal({address, name, owner})` and `pairAccount({url, name})` (each → the new Soul's id),
 * `login({url, wait})` (→ `{connected}` or the approval `{link, code}`; `wait` waits a bounded time for an approval
 * already asked), `hasAccount()`, `ask(soul, req)` (one daemon request; the first starts the Soul's client) and
 * `dress(soul, req)` (a wear or look-set waited to its end) and `bodies(gateway)` (the names of the world's bodies).
 * `names` is machineNames' set, `again` the command as it was run. → the answer.
 */
export async function castUp({ home, cast, owner, names, io, again = `${commandPrefix()} cast up`, noListener = false, now = Date.now, joinMs = JOIN_MS, wornMs = WORN_MS, every = 250 }) {
  const t0 = now();
  const taken = cast.souls.filter((s) => takenFromMachine(s.name, names)).map((s) => s.name);
  if (taken.length) fail('cast-name-taken', `${taken.join(', ')}: a name taken from this computer or its account; each Soul gets a character's own name`);
  // what a rule of this computer kept from the world or the home: the question for all of them; anything else as it was
  const kept = async (e) => (await import('../pair/kept-out.mjs')).keptOut(e, { home, url: cast.world, ask: () => castAsk(home, cast) });
  const address = await io.address(cast.world).catch(async (e) => { throw await kept(e); });
  const local = loopback(address.directory);
  const keptOf = keptIn(home, address);
  const toPair = cast.souls.filter((s) => !keptOf(s.name));
  // soul.game (any world not on this computer): one login the owner made, never a pairing code per Soul.
  const how = local ? 'local' : 'account';
  if (toPair.length && !local && !io.hasAccount()) {
    const login = await io.login({ url: cast.world }).catch(async (e) => { throw await kept(e); });
    if (!login.connected) {
      return { ok: true, step: 'approve-login', world: cast.world, link: login.link, code: login.code, waiting: toPair.map((s) => s.name), exit: 2,
        say: `Nothing is paired yet. Your owner approves one login for this computer, once, for the whole cast: they open ${login.link} signed in and check the code ${login.code}. Then run cast up again: it pairs ${toPair.length === 1 ? 'the Soul' : `all ${toPair.length}`} with no code.` };
    }
  }
  const rows = [];
  let blocked = null; // the last Soul's: its question names the others too
  // `body`, `look` or `none`; `unread` when the world does not confirm it in time; undefined from an older client's process
  const wornBy = async (id, within) => {
    for (const until = now() + within; ;) {
      const st = await io.ask(id, { op: 'status', peek: true, worn: true }).catch(() => ({ worn: 'unread' }));
      if (st?.worn !== 'unread' || now() >= until) return st?.worn;
      await sleep(every);
    }
  };
  for (const s of cast.souls) {
    const t = now();
    const row = { name: s.name, character: s.character, ...lookOf(s) };
    let id = keptOf(s.name);
    if (id) row.paired = 'kept';
    else {
      try {
        id = local ? await io.pairLocal({ address, name: s.name, owner: owner ?? cast.owner ?? 'owner' }) : await io.pairAccount({ url: cast.world, name: s.name });
        row.paired = how;
      } catch (was) {
        const e = await kept(was);
        if (e.ask) throw e;
        rows.push({ ...row, paired: 'failed', code: e.code ?? 'pair-failed', detail: String(e.message ?? e).slice(0, 160) });
        continue;
      }
    }
    row.id = id;
    // SOUL.md: who this Soul is, written only where none exists (the owner's, once there).
    const dir = soulDirOf(home, id), self = join(dir, 'SOUL.md'), words = `# ${s.name}\n${s.character}\n`;
    // Made by an earlier run of this very entry: a Soul of its owner's may share a name with one in a cast (an example's, too).
    // One that was here before any cast and has no SOUL.md gets one with an empty line more, so that no later run takes it for its own.
    const ours = row.paired === 'kept' && textOf(self) === words;
    if (existsSync(self)) row.soul_md = 'kept';
    else {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      try { writeFileSync(self, row.paired === 'kept' ? `# ${s.name}\n\n${s.character}\n` : words, { flag: 'wx' }); row.soul_md = 'written'; } catch { row.soul_md = 'kept'; }
    }
    // Its client never had the world (one a sandbox ended leaves its file, with no place in the world's stream): an earlier
    // run of this file was kept by a sandbox, so its first turn is still to come.
    const unborn = ours && !readJson(join(dir, 'runtime', 'daemon.json')).cursor;
    if (noListener) try { setListening(dir, 'no'); } catch (e) { throw await kept(e); } // before its client runs: nothing listens in between
    // Joins: its client starts and its first join births the body (born named: the name went with the pairing).
    let body = null;
    for (const until = now() + joinMs; ;) {
      const st = await io.ask(id, { op: 'status', peek: true }).catch((e) => ({ ok: false, code: e.code ?? 'daemon-not-started', detail: String(e.message ?? e).slice(0, 160), ...askOf(e) }));
      if (st?.body) { body = st.body; break; }
      if (st?.ask) blocked = st; // another try ends the same, and so does the next Soul's
      if (st?.ask || now() > until) { row.joined = false; row.code = st?.code ?? 'not-born'; if (st?.detail && !st.ask) row.detail = st.detail; break; }
      await sleep(every);
    }
    if (body) row.joined = true;
    if (body && unborn) row.first = true;
    // Its look. What a kept Soul wears is its own or its owner's choice. One of this file's that wears nothing was left so
    // by the run that made it (soulsimulation#11007), and gets the file's now; any other is left as born, and told of.
    const chosen = s.body !== undefined || s.look !== undefined; // the file dresses it; else it stays as born
    const worn = !chosen ? undefined : body && row.paired === 'kept' ? await wornBy(id, ours ? wornMs : 0) : 'none';
    if (ours && worn === 'unread') row.dressed = { unknown: 'look-unread' };
    if (body && worn === 'none' && row.paired === 'kept' && !ours) row.as_born = true;
    else if (body && worn === 'none') {
      const req = s.body ? { op: 'wear', body: s.body } : { op: 'look-set', params: JSON.stringify(typeof s.look === 'string' ? { preset: s.look } : s.look) };
      const r = await io.dress(id, req).catch((e) => ({ ok: false, code: e.code ?? 'dress-failed' }));
      if (r?.stillRunning) row.dressed = { pending: true, sequence: r.sequence };
      else if (r?.receiptUnavailable) row.dressed = { unknown: r.code, sequence: r.sequence };
      else row.dressed = r?.ok === true ? true : { refused: r?.code ?? 'failed' };
    }
    row.ms = now() - t;
    rows.push(row);
  }
  const said = rows.map(({ character, first, ...r }) => r);
  if (blocked) {
    const list = (rs) => rs.map((r) => r.name).join(', '), here = rows.filter((r) => r.joined);
    return { ok: false, code: blocked.code, world: cast.world, souls: said, ...askOf(blocked), ms: now() - t0, exit: 1,
      say: `Paired, each login kept here: ${list(rows.filter((r) => r.id))}. ${here.length ? `In the world: ${list(here)}. ` : ''}` +
        askFirst(here.length ? 'the clients of the others' : 'their clients', 'they may not be in the world', again, !noListener) };
  }
  // The director's notes: the cast written in when the file is not there; an owner's notes are never touched.
  const notesFile = join(home, 'director', 'NOTES.md');
  let notes = 'kept';
  if (!existsSync(notesFile)) {
    mkdirSync(join(home, 'director'), { recursive: true, mode: 0o700 });
    try { writeFileSync(notesFile, notesText({ world: cast.world, story: cast.story, rows: rows.filter((r) => r.id), now: now() }), { flag: 'wx' }); notes = 'written'; } catch { notes = 'kept'; }
  }
  const failed = rows.filter((r) => r.paired === 'failed' || r.joined === false || (r.dressed && r.dressed !== true));
  const ready = rows.filter((r) => r.joined && !failed.includes(r)).length;
  const reason = (r) => r.dressed?.pending ? `receipt ${r.dressed.sequence} --wait` : r.code ?? r.dressed?.unknown ?? r.dressed?.refused ?? 'failed';
  // A look the first run left out and this one gave is told: the owner may have wondered at it.
  const late = rows.filter((r) => r.paired === 'kept' && r.dressed === true).map((r) => r.name);
  // One not of this file's making that wears nothing: left so, and how to dress it.
  const born = rows.filter((r) => r.as_born).map((r) => `${r.name} (\`${frontOf(r, rows)} ${r.body ? `wear ${r.body}` : `look set ${r.look === 'params' ? '<params.json>' : r.look}`}\` dresses it)`);
  // The world has no such body: its bodies are named, and how to dress the Soul.
  const bare = rows.filter((r) => r.dressed?.refused === 'body-unknown'), bodies = bare.length ? await io.bodies(address.gateway) : [];
  const shown = bodies.slice(0, BODIES_SHOWN), more = bodies.length - shown.length;
  const dress = !bare.length ? '' : `${shown.length ? `This world's bodies: ${shown.join(', ')}${more ? ` and ${more} more` : ''}. ` : ''}` +
    `Correct the file and run cast up again, or dress ${bare.map((r) => `${r.name} with \`${frontOf(r, rows)} wear <body>\``).join(', ')}. `;
  // soulsimulation#9535: a Soul just paired has had no turn, and nothing wakes it: its first is named here
  const turns = rows.filter((r) => r.joined && (r.paired !== 'kept' || r.first)).map((r) => turnRun(frontOf(r, rows)));
  return { ok: failed.length === 0, world: cast.world, souls: said, ...(shown.length ? { bodies: shown } : {}), ...(turns.length ? { turns } : {}), notes, ms: now() - t0, exit: failed.length ? 1 : 0,
    say: `${ready} of ${rows.length} Souls ready in the world${failed.length ? `; not ready: ${failed.map((r) => `${r.name} (${reason(r)})`).join(', ')}` : ''}. ${late.length ? `Dressed only now: ${late.join(', ')}. ` : ''}${born.length ? `Left as born, not made by this file: ${born.join(', ')}. ` : ''}${dress}` +
      `Kept: ${rows.filter((r) => r.paired === 'kept').length}. Notes: .souls/director/NOTES.md (${notes}). ${turns.length ? 'Give each its first turn now (\`turns\`), then \`next\`: ' : 'Next: '}\`help director\`.` };
}

/**
 * The reach outside for `castUp` on this computer: the client's own pairing, login and account. `ask` and `dress`
 * come from the thin command (they start and reach a Soul's client); `label` is what the approval card calls the agent.
 */
export function castIo(home, { ask, dress, label }) {
  return {
    address: (url) => pairAddress(url),
    hasAccount: () => hasAccount(home),
    ask, dress,
    bodies: (gateway) => worldBodies(gateway),
    // The local world's own pairing: asked, and approved at once by its dev sign-in's test person (loopback only).
    pairLocal: async ({ address, name, owner }) => {
      let approving = null;
      const out = await pair({ home, ...address, device: 'this computer', label, name, until: Date.now() + PAIR_MS,
        onAsk: ({ code }) => {
          approving = fetch(new URL('/v1/pair/approve', address.directory), { method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ code, confirm: true, test_person: owner }) }).then((r) => r.status, () => 0);
        } });
      if (out.pending) fail('cast-pair-local', `the local world did not approve the pairing (its answer: ${await approving})`);
      return out.soul;
    },
    // The computer's login: the account pairs a new Soul at once, then names it, so its first join carries the name.
    pairAccount: async ({ url, name }) => {
      const paired = await accountPair(home, null, url, { fresh: true });
      await soulProfile(home, paired.soul, ['name', name]);
      return paired.soul;
    },
    // One login for the whole cast: asked once (a later run gives the same request), then polled once, at once.
    login: async ({ url }) => {
      const asked = await login(home, [url]);
      if (asked.connected) return { connected: true };
      const polled = await login(home, [url, '--wait'], { sleep: () => Promise.reject(Object.assign(new Error('waiting'), { code: 'cast-login-waiting' })) })
        .catch((e) => { if (e.code === 'cast-login-waiting') return null; throw e; });
      return polled?.connected ? { connected: true } : { connected: false, link: asked.link, code: asked.code };
    },
  };
}

/** The machine's own names, read here (never printed). */
export function machineNamesHere(home, env = process.env) {
  let user = null;
  try { user = userInfo().username; } catch { /* none */ }
  return machineNames({ host: hostname(), user, env, config: readJson(join(home, 'config.json')) });
}
