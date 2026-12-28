// souls#6421: a world creator's agent pairs in one call, `god pair <world> --creator <grant> --wait`: `god pair`, then
// `god start`, in one process, as a Soul's `pair --wait` (souls#6416). The same call at every stage: asked (the link and
// code on stderr at once), still waiting after PAIR_WAIT_S (exit 2: the same call waits for the same request), approved
// (the creator's client started, one answer), and run again once connected (answered so, nothing asked or changed).
// It waits for the request it asked, in this world's own file (`godFile`), never for another world's.
//
// The one answer, at most GOD_ANSWER_MOST bytes: `{ok, step, connected, world, say, next, help}`. Once connected with
// nothing waiting from the page, `next` is the first build: one command that places it near where Souls arrive, sent as it
// is printed (`first-build.mjs`, soulsimulation/soulsimulation#10091); `say` adds a picture and one line to the owner. With
// the owner's messages waiting, `next` is those.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { addressOf, worldOf } from '../pair/address.mjs';
import { CREATOR_WORDS, PAIR_WAIT_S, firstStartOwed, godFile, markStarted, startWait } from '../pair/here.mjs';
import { soulsWithTokens, worldsOf } from '../home/home.mjs';
import { keyAt } from '../home/world-key.mjs';
import { inWorldOf, nowHolds } from '../home/seats.mjs';
import { commandPrefix } from '../cli/help-text.mjs';
import { commandWord } from '../cli/command-names.mjs';
import { askFirst } from '../daemon/allow-ask.mjs';
import { askOf } from '../soul/clean.mjs';
import { arrivesOf, FIRST_BUILD, firstBuildOf } from './first-build.mjs';

/** At most this many bytes in the answer: `say` is shortened to fit, never a field dropped. */
export const GOD_ANSWER_MOST = 1024;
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
  return [commandPrefix(), 'god', 'pair', commandWord(addressOf(url)), '--creator', commandWord(grant), '--wait', ...(within !== undefined ? ['--within', commandWord(within)] : [])].join(' ');
}

/** This home's creator of the world at `address` (`{world, directory}`, no network), by its world and kept address. */
export function creatorIn(home, { world, directory }) {
  let config = {};
  try { config = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')); } catch { return null; }
  const key = keyAt(config.worlds, { world, directory });
  if (!key) return null;
  return soulsWithTokens(home).find((id) => id.startsWith('c_') && worldsOf(home, id).includes(key)) ?? null;
}

/** What the agent does after the first build's command, in the answer's `say`. `which`, here and below: the words that
 *  choose this world, in a home with several. */
const afterBuild = (which = '') => `Then take a picture with \`${commandPrefix()} god look <id> --out <file>${which}\` (an id from its answer), and tell your owner in one line what is new and where.`;

/** The first build when no command for it was found (no free spot, or the copy cannot be read yet): `{next, say}`, the
 *  search that ends in one. `arrives`, `[x, z]` metres, is where Souls arrive, when the world says. */
export function firstBuild(arrives = null, which = '') {
  const p = commandPrefix();
  return { next: `${p} god recommend "${FIRST_BUILD}"${which}`,
    say: 'The next line names a scene to place' + (arrives ? `; \`${p} god free 8x8 --near ${arrives.join(',')}${which}\` names a clear spot near where Souls arrive` : '') + `. ${afterBuild(which)}` };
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
 * (null when they could not be read), `kept` the refusal of an app's sandbox, with the owner's question.
 */
async function connect(id, ask, within) {
  let connected = false, kept = null;
  for (const until = Date.now() + within; ; await new Promise((ok) => setTimeout(ok, 500))) {
    const s = await ask(id, { op: 'status', peek: true }, Math.max(1000, until - Date.now())).catch((e) => { if (e.ask) kept = e; return null; });
    connected = s?.connected === true;
    if (kept) return { connected, waiting: null, kept }; // an app's sandbox: another try ends the same
    if (connected || Date.now() + 500 > until) break;
  }
  // the count alone: `pending` with no list sends nothing and takes nothing
  const p = connected ? await ask(id, { op: 'pending' }, 10_000).catch(() => null) : null;
  const waiting = typeof p?.mail === 'number' ? p.mail : null;
  return { connected, waiting };
}

/** The answer once the creator is this home's: connected, and the first build (or the owner's messages) next. */
async function connectedAnswer(home, id, world, { ask, within, first, again }) {
  const { connected, waiting, kept } = await connect(id, ask, within);
  const p = commandPrefix(), which = inWorldOf(home, id); // in a home with several worlds, the words that choose this one
  // Not `godAnswer`'s: the question stands whole. Its first start stays owed, so the call after a yes gives the first build.
  if (kept) {
    return { exit: 1, ok: false, step: 'not-started', code: kept.code, connected, world, approved: true, ...askOf(kept),
      say: `Approved: this computer's agent is ${world}'s creator, and its login is kept here. ${askFirst('the creator\'s client', 'you cannot build from here', again)}` };
  }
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
  const askOne = (r) => ask(id, r, 10_000), found = await firstBuildOf({ home, world, ask: askOne, which }).catch(() => null);
  const { next, say } = found ? { next: found.command, say: `It places ${found.what} near where Souls arrive, on ground free just now. ${afterBuild(which)}` } : firstBuild(await arrivesOf(askOne), which);
  return godAnswer({ step: 'connected', connected, world, next,
    say: `Connected: this computer's agent is ${world}'s creator. Unless your owner said no first build, run the next line now, as it is. ${say}${nowHolds(home, id)}` });
}

/**
 * `god pair <url> --creator <grant> --wait [--within <s>]`. `pairOnce(words, say)` asks (or gives the young request
 * again), `say` writing the asked line; `ask(id, req, ms)` asks the creator's client; `tell(text)` writes plain words
 * for the person (stderr). Resolves to the answer with `exit`: 0 connected (or already), 1 refused, 2 still waiting.
 */
export async function godPairWait({ home, url, grant, within, pairOnce, ask, tell = () => {}, connectWithin = CONNECT_WITHIN_MS, unit, sleep }) {
  const address = worldOf(url), world = address.world;
  const here = creatorIn(home, address), again = godAgain({ url, grant, within });
  if (here) {
    const first = firstStartOwed(home, here);
    const answer = await connectedAnswer(home, here, world, { ask, within: connectWithin, first, again });
    if (first && !answer.exit) markStarted(home, here);
    return { exit: 0, ...answer };
  }
  const words = godWaitWords(again);
  const asked = await pairOnce(words, (v) => tell(`Approve on the ${world} page: press Approve on the card, or open ${v.link} signed in. ` +
    `Check it shows the code ${v.code}.\n${JSON.stringify({ ok: v.ok, step: v.step, link: v.link, code: v.code, ...(v.resumed ? { resumed: true } : {}), say: v.say })}\n`));
  const { exit, ...out } = await startWait({ home, file: godFile(world), within: within ?? PAIR_WAIT_S, words, tell, unit, sleep });
  if (exit === 2) return { exit, ...godAnswer({ step: 'waiting', connected: false, world, extra: { code: asked?.code ?? out.code, link: asked?.link ?? out.link }, say: out.say, next: again }) };
  if (exit !== 0) return { exit, ...godAnswer({ ok: false, step: out.step, connected: false, world, extra: { code: out.code }, say: out.say, ...(out.code === 'declined' ? {} : { next: again }) }) };
  const answer = await connectedAnswer(home, out.soul, world, { ask, within: connectWithin, first: true, again });
  if (!answer.exit) markStarted(home, out.soul);
  return { exit: 0, ...answer };
}
