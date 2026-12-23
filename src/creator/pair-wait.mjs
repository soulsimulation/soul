// souls#6421: a world creator's agent pairs in one call, `god pair <world> --creator <grant> --wait`: `god pair`, then
// `god start`, in one process, as a Soul's `pair --wait` (souls#6416). The same call at every stage: asked (the link and
// code on stderr at once), still waiting after PAIR_WAIT_S (exit 2: the same call waits for the same request), approved
// (the creator's client started, one answer), and run again once connected (answered so, nothing asked or changed).
// It waits for the request it asked, in this world's own file (`godFile`), never for another world's.
//
// The one answer, at most GOD_ANSWER_MOST bytes: `{ok, step, connected, world, say, next, help}`. Once connected with
// nothing waiting from the page, `next` is the first build: `god recommend` for FIRST_BUILD, its example batch placed
// near where Souls arrive, a picture, and one line to the owner. With the owner's messages waiting, `next` is those.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { worldOf } from '../pair/address.mjs';
import { CREATOR_WORDS, PAIR_WAIT_S, firstStartOwed, godFile, markStarted, startWait } from '../pair/here.mjs';
import { soulsWithTokens, worldsOf } from '../home/home.mjs';
import { inWorldOf, nowHolds } from '../home/seats.mjs';
import { commandPrefix } from '../cli/help-text.mjs';

/** At most this many bytes in the answer: `say` is shortened to fit, never a field dropped. */
export const GOD_ANSWER_MOST = 1024;
/** What the first build asks the library for. */
export const FIRST_BUILD = 'a place to sit by a fire';
/** How long the creator's client, just started, is given to connect, all its asks together. */
export const CONNECT_WITHIN_MS = 20_000;

/** The words of the wait: it waits itself, so the agent is never told to end its turn or run `god start`. */
export const godWaitWords = (again) => ({
  ...CREATOR_WORDS,
  asked: () => 'Waiting here for the world owner\'s approval: they press Approve on the card on the world page (or open the link ' +
    'signed in) and check the code. Approved, this command starts the creator\'s client.',
  waiting: (bound) => `No answer yet after ${bound} s; nothing is running. Run the same command again: it waits for this same request, with the same code.`,
  refused: (code) => `Not approved (${code}): nothing joined the world and nothing is running. The same command asks again with a new code.`,
  approved: undefined,
});

/** The command as the agent runs it again: its url, grant and words, nothing else. */
export function godAgain({ url, grant, within }) {
  return [commandPrefix(), 'god', 'pair', url, '--creator', grant, '--wait', ...(within !== undefined ? ['--within', String(within)] : [])].join(' ');
}

/** This home's creator of the world at `address` (`{world, directory}`, no network), by its world and kept address. */
export function creatorIn(home, { world, directory }) {
  let config = {};
  try { config = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')); } catch { return null; }
  let kept = null;
  try { kept = new URL(config.worlds?.[world]?.url).origin; } catch { return null; }
  if (kept !== new URL(directory).origin) return null;
  return soulsWithTokens(home).find((id) => id.startsWith('c_') && worldsOf(home, id).includes(world)) ?? null;
}

/** The first build, as the answer's `next`: one recommend line, then where it goes, its picture and the owner's line.
 *  `arrives`, `[x, z]` metres, is where the world's host puts new Souls (its root's field 93, souls#6723): a clear
 *  spot near it is named by `god free`. A world that says none: `god map`'s `arrives`, when it does. `which`: the words
 *  that choose this world, in a home with several. */
export function firstBuild(arrives = null, which = '') {
  const p = commandPrefix(), at = arrives ? arrives.join(',') : null;
  return `${p} god recommend "${FIRST_BUILD}"${which}; place its example batch near where Souls arrive` +
    (at ? ` (${at}: ${p} god free 4x4 --near ${at}${which} names a clear spot)` : '') + `, take a picture with ` +
    `${p} god look <id> --out <file>${which}, and tell your owner in one line what is new and where.`;
}

/** souls#6723: where the world's host puts new Souls, `[x, z]` metres, from the root's field 93 in the creator's copy;
 *  null when the world says none or the copy cannot be read. */
export const ARRIVES_FIELD = '93';
async function arrivesOf(id, ask) {
  const root = await ask(id, { op: 'fields' }, 10_000).catch(() => null);
  const v = root?.fields?.[ARRIVES_FIELD];
  return Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) ? v.map((mm) => Math.round(mm / 100) / 10) : null;
}

/** The answer, at most GOD_ANSWER_MOST bytes: `say` shortened from its end until it fits. */
export function godAnswer({ ok = true, step, connected, world, say, next = null, extra = {} }) {
  const answer = { ok, step, connected, world, ...extra, say, next, help: `${commandPrefix()} god help creator` };
  const over = () => Buffer.byteLength(JSON.stringify(answer)) - GOD_ANSWER_MOST;
  for (let text = say; over() > 0 && text;) { text = text.slice(0, -Math.max(1, Math.ceil(over() / 4))); answer.say = text ? `${text}…` : ''; }
  return answer;
}

/**
 * The creator's client started (or found running) and given up to `within` ms to connect; then what waits from the
 * page. `ask(id, req, ms)` asks the creator's client. `{connected, waiting}`: `waiting` the owner's open messages
 * (null when they could not be read).
 */
async function connect(id, ask, within) {
  let connected = false;
  for (const until = Date.now() + within; ; await new Promise((ok) => setTimeout(ok, 500))) {
    const s = await ask(id, { op: 'status' }, Math.max(1000, until - Date.now())).catch(() => null);
    connected = s?.connected === true;
    if (connected || Date.now() + 500 > until) break;
  }
  // the count alone: `pending` with no list sends nothing and takes nothing
  const p = connected ? await ask(id, { op: 'pending' }, 10_000).catch(() => null) : null;
  const waiting = typeof p?.mail === 'number' ? p.mail : null;
  return { connected, waiting };
}

/** The answer once the creator is this home's: connected, and the first build (or the owner's messages) next. */
async function connectedAnswer(home, id, world, { ask, within, first }) {
  const { connected, waiting } = await connect(id, ask, within);
  const p = commandPrefix(), which = inWorldOf(home, id); // in a home with several worlds, the words that choose this one
  if (!connected) {
    return godAnswer({ step: 'not-connected', connected, world,
      say: `Approved: this computer's agent is ${world}'s creator, but its client did not connect yet. Run \`${p} god status${which}\` in a few seconds; ` +
        `connected: true means it holds the world.${nowHolds(home, id)}` });
  }
  if (waiting) {
    return godAnswer({ step: first ? 'connected' : 'here', connected, world, next: `${p} god pending${which}`,
      say: `${first ? 'Connected' : 'Already connected'}: this computer's agent is ${world}'s creator. Your owner left ${waiting} message(s) on the page: read them first.${first ? nowHolds(home, id) : ''}` });
  }
  if (!first) {
    return godAnswer({ step: 'here', connected, world, next: `${p} god describe${which}`,
      say: `Already connected: this computer's agent is ${world}'s creator. Nothing was asked and nothing changed.` });
  }
  return godAnswer({ step: 'connected', connected, world, next: firstBuild(await arrivesOf(id, ask), which),
    say: `Connected: this computer's agent is ${world}'s creator. Unless your owner said no first build, do the next line now.${nowHolds(home, id)}` });
}

/**
 * `god pair <url> --creator <grant> --wait [--within <s>]`. `pairOnce(words, say)` asks (or gives the young request
 * again), `say` writing the asked line; `ask(id, req, ms)` asks the creator's client; `tell(text)` writes plain words
 * for the person (stderr). Resolves to the answer with `exit`: 0 connected (or already), 1 refused, 2 still waiting.
 */
export async function godPairWait({ home, url, grant, within, pairOnce, ask, tell = () => {}, connectWithin = CONNECT_WITHIN_MS, unit, sleep }) {
  const address = worldOf(url), world = address.world;
  const here = creatorIn(home, address);
  if (here) {
    const first = firstStartOwed(home, here);
    const answer = await connectedAnswer(home, here, world, { ask, within: connectWithin, first });
    if (first) markStarted(home, here);
    return { exit: 0, ...answer };
  }
  const again = godAgain({ url, grant, within }), words = godWaitWords(again);
  const asked = await pairOnce(words, (v) => tell(`Approve on the ${world} page: press Approve on the card, or open ${v.link} signed in. ` +
    `Check it shows the code ${v.code}.\n${JSON.stringify({ ok: v.ok, step: v.step, link: v.link, code: v.code, ...(v.resumed ? { resumed: true } : {}), say: v.say })}\n`));
  const { exit, ...out } = await startWait({ home, file: godFile(world), within: within ?? PAIR_WAIT_S, words, tell, unit, sleep });
  if (exit === 2) return { exit, ...godAnswer({ step: 'waiting', connected: false, world, extra: { code: asked?.code ?? out.code, link: asked?.link ?? out.link }, say: out.say, next: again }) };
  if (exit !== 0) return { exit, ...godAnswer({ ok: false, step: out.step, connected: false, world, extra: { code: out.code }, say: out.say, ...(out.code === 'declined' ? {} : { next: again }) }) };
  const answer = await connectedAnswer(home, out.soul, world, { ask, within: connectWithin, first: true });
  markStarted(home, out.soul);
  return { exit: 0, ...answer };
}
