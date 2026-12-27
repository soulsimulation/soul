// An operator of a site edits its worlds beside each world's creator, under an id of its own (the engine's
// docs/architecture/godmode.md, "Operators of the site"). The role is an account's, kept by the site's directory and
// given there by hand; this client only signs in with it, and only when a command says so.
//
// - `login <world url> --operator` connects this computer as an operator of that site, approved on the site by the
//   person who has the role. It is a connection of its own (`operator` among `accounts`): it reaches no Soul, and the
//   ordinary one never acts as an operator.
// - `god <verb> ... --world <name> --as-operator` runs that verb in one world of the site as its operator. Without the
//   word nothing does, whatever is connected; and in a world whose creator's seat this home holds it is refused, so a
//   person edits a world of their own as its creator.
// - Each world an operator is in has a home of its own inside this one, `operator/<world>/`: the copy, the build sessions
//   and the seat of an operator never mix with a creator's or a Soul's.
// - The seat's token is good for one world and some minutes. A command or the background process that finds it nearly
//   over asks the world's gateway for the next one, which asks the directory whether the account still has the role.
//   With no command for IDLE_MS the background process ends instead.
import { mkdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fetchFresh } from '../home/fetch.mjs';
import { putPrivate, readHeld } from '../home/held.mjs';
import { CREDENTIALS, Refused, seatIsPrivate, soulsWithTokens, worldsOf } from '../home/home.mjs';
import { addressOf } from './account.mjs';
import { isOperator } from './operator-id.mjs';
import { localId } from '../pair/pair.mjs';
import { worldNameOf } from '../pair/address.mjs';
import { keyAt } from '../home/world-key.mjs';

const FOLDER = 'operator';
/** A token with less than this left is not begun with: the next is asked for. */
export const LEFT_MS = 3 * 60_000;
/** A command that finds a token older than this asks for the next, so that it is told in words that the role was taken
 *  away: as often as the world asks for what is signed in. */
export const SURE_MS = 15_000;
/** How long the background process of an operator goes on after the last command. */
export const IDLE_MS = 30 * 60_000;
const fail = (code, detail) => { throw new Refused(code, detail); };

function read(home, name) {
  const path = join(home, name);
  try {
    if (name === CREDENTIALS && !seatIsPrivate(path).ok) fail('credentials-too-open', 'credentials.json must be mode 600');
    return JSON.parse(readHeld(path));
  } catch (e) {
    if (e.code === 'ENOENT') return {};
    if (e instanceof Refused) throw e;
    fail('home-unreadable', `${name} cannot be read`);
  }
}

/** Whether `home` is an operator's own in another, and which world's. */
export const operatorWorldOf = (home) => (basename(dirname(home)) === FOLDER && read(home, 'config.json').operator ? basename(home) : null);

/** What the gateway's refusal means for the person. */
const REFUSED = {
  'not-an-operator': 'the connected account is no operator of this site (or no more): the people who run the site give that role',
  'session-refused': 'this site does not take this operator\'s connection: it ended after 30 days, it was disconnected, or its engine knows no operators yet; `login <world url> --operator --again` connects anew',
  'not-the-creator': 'this site\'s engine knows no operators yet',
};

/** The world's gateway asked for an operator's token with the account's connection `account`. */
async function exchange(gateway, account, send) {
  const at = new URL(gateway);
  at.protocol = at.protocol === 'wss:' ? 'https:' : 'http:';
  at.pathname = `${at.pathname.replace(/\/v2\/ws$/, '')}/v2/creator-token`;
  at.search = '';
  let r, b;
  try {
    r = await send(at, { method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer operator:${account}` } });
    b = await r.json();
  } catch { fail('operator-unreachable', 'the world did not answer: nothing was sent; try again'); }
  if (!r.ok) fail(String(b.refused ?? 'operator-refused'), REFUSED[b.refused] ?? b.detail ?? 'the world refused an operator\'s sign-in');
  // Never a creator's token by mistake: what is not said to be an operator's, under an operator's id, is not used.
  if (b.as !== 'operator' || !isOperator(b.grant) || !String(b.token).startsWith(`${b.grant}.`) || !(b.expires_in > 0)) fail('operator-answer', 'the world did not answer with an operator\'s token');
  return b;
}

/**
 * The token of the operator's home `home`, good for LEFT_MS or more: the one it holds, or the next when that is nearly
 * over or older than `most` ms. `{seat, token, at, until}`, `at` and `until` in ms.
 */
export async function operatorToken(home, { most = Infinity, send = fetchFresh, now = Date.now } = {}) {
  const world = operatorWorldOf(home), c = read(home, 'config.json'), creds = read(home, CREDENTIALS);
  if (!world) fail('not-an-operators-home', 'this home is no operator\'s');
  const [seat, held] = Object.entries(creds.souls ?? {}).map(([id, w]) => [id, w?.[world]]).find(([, t]) => typeof t?.token === 'string') ?? [];
  if (held && held.until - now() >= LEFT_MS && now() - held.at < most) return { seat, ...held };
  const main = dirname(dirname(home)), account = read(main, CREDENTIALS).accounts?.[c.operator.alias]?.token;
  if (typeof account !== 'string') fail('operator-login-first', 'this computer is connected as no operator: `login <world url> --operator`');
  const b = await exchange(c.worlds[world].gateway, account, send), id = localId(b.grant);
  const token = { token: b.token, at: now(), until: now() + b.expires_in * 1000 };
  putPrivate(join(home, CREDENTIALS), { souls: { [id]: { [world]: token } } });
  return { seat: id, ...token };
}

/**
 * `--world <name> --as-operator` in the home `main`: that world's operator home, signed in, and what every answer says.
 * `name` is the world's name in its address, or the address.
 */
export async function asOperator(main, name, { as, send = fetchFresh, get = fetchFresh, now } = {}) {
  if (typeof name !== 'string' || !name) fail('usage', '--as-operator needs --world <name>: an operator edits one named world at a time');
  const c = read(main, 'config.json'), creds = read(main, CREDENTIALS);
  const connected = Object.entries(c.accounts ?? {}).filter(([alias, a]) => a.operator === true && typeof creds.accounts?.[alias]?.token === 'string' && (as === undefined || alias === as));
  if (!connected.length) fail('operator-login-first', 'this computer is connected as no operator: `login <world url> --operator`');
  if (connected.length > 1) throw Object.assign(new Refused('which-operator', 'connected as an operator of more than one site: add --as'), { choices: connected.map(([alias]) => `--as ${alias}`) });
  const [alias, account] = connected[0];
  const slug = name.trim().toLowerCase().replace(/\s+/g, '-');
  if (!/^https?:/.test(name) && !/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) fail('operator-world', 'name a world as its address does (eden in /w/eden/), or give the address');
  const at = await addressOf(/^https?:/.test(name) ? name : `${account.origin}/w/${slug}/`, get);
  if (at.directory !== account.origin) fail('operator-other-site', `that world is of another site than the one this computer is connected to as an operator (${account.origin})`);
  const here = keyAt(c.worlds, at), own = here && soulsWithTokens(main).find((id) => id.startsWith('c_') && worldsOf(main, id).includes(here));
  if (own) fail('operator-own-world', 'this home holds this world\'s creator\'s seat: run the command without --as-operator');
  const home = join(main, FOLDER, at.world), before = read(home, 'config.json');
  if (before.worlds?.[at.world] && originOf(before.worlds[at.world].url) !== at.directory) fail('world-conflict', 'this home keeps a world of that name of another site');
  if (before.worlds?.[at.world]?.gateway !== at.gateway || before.operator?.alias !== alias) {
    const worldName = await worldNameOf(at.directory, at.world, { get });
    mkdirSync(home, { recursive: true, mode: 0o700 });
    putPrivate(join(home, 'config.json'), { ...before, operator: { alias }, worlds: { [at.world]: { url: at.url, gateway: at.gateway, ...(worldName ? { name: worldName } : {}) } } });
  }
  const { seat } = await operatorToken(home, { most: SURE_MS, send, ...(now ? { now } : {}) });
  return { home, seat, world: at.world, acting: `as an operator of this site, in ${read(home, 'config.json').worlds[at.world].name ?? at.world}, not as its creator` };
}
const originOf = (url) => { try { return new URL(url).origin; } catch { return null; } };

/** The requests that read or answer what somebody wrote to the world's creator: the owner's messages and the prayers. */
const LETTERS = ['pending', 'ack', 'prayers', 'aside', 'answer'];
/** What is a creator's alone, said here before the site would refuse it. */
export function operatorMay(asked) {
  const what = asked.pair !== undefined || asked.start ? 'pair a creator' : asked.directory || LETTERS.includes(asked.req?.op) ? 'read or answer what is the creator\'s (prayers, messages, visitors), or hand the world on'
    : asked.build?.helper ? 'send a helper' : null;
  if (what) fail('operator-edits-only', `an operator edits the world and handles its files; it does not ${what}`);
}
