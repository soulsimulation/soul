// W15: computer account connections. Tokens and pending poll credentials never leave credentials.json.
import { randomBytes } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { commandWord } from '../cli/command-names.mjs';
import { request } from '../daemon/client.mjs';
import { putPrivate } from '../home/held.mjs';
import { byItself } from '../home/lock.mjs';
import { CREDENTIALS, Refused, firstStaysDefault, runtimeOf, seatIsPrivate, soulRowsOf, soulsWithTokens } from '../home/home.mjs';
import { keyFor, rowFor, slugOf, tokensWith } from '../home/world-key.mjs';
import { pairAddress, standing, worldNameOf } from '../pair/address.mjs';
import { localId } from '../pair/pair.mjs';
import { writeGuide } from '../home/guide.mjs';
import { fitPhoto, LIMITS, profileRefusal } from './photo.mjs';
import { fetchFresh } from '../home/fetch.mjs';

const ALIAS = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$/;
const fail = (code, detail) => { throw new Refused(code, detail); };
function read(home, name) {
  const path = join(home, name);
  try {
    if (name === CREDENTIALS && !seatIsPrivate(path).ok) fail('credentials-too-open', 'credentials.json must be mode 600');
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return {};
    if (e instanceof Refused) throw e;
    fail('home-unreadable', `${name} cannot be read`);
  }
}
function put(home, name, value) {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  putPrivate(join(home, name), value);
}
/** `fn` changes the home's file `name` as it is now, and it is written back: nothing another command wrote meanwhile is lost. Gives `fn`'s value. */
const change = (home, name, fn, options) => byItself(home, () => { const now = read(home, name), out = fn(now); put(home, name, now); return out; }, options);
const setLogin = (home, alias, pending) => change(home, CREDENTIALS, (x) => { x.pendingLogins = { ...x.pendingLogins, [alias]: pending }; });
const dropLogin = (home, alias) => change(home, CREDENTIALS, (x) => { if (x.pendingLogins) delete x.pendingLogins[alias]; });
const option = (args, flag) => { const k = args.indexOf(flag); return k < 0 ? undefined : args[k + 1]; };
const has = (args, flag) => args.includes(flag);
const urlArg = (args) => args.find((s) => /^https?:\/\//.test(s));
const random = () => randomBytes(32).toString('base64url');
export async function addressOf(url, get = fetchFresh) {
  let at; try { at = new URL(url); } catch { fail('account-world', 'name the world URL'); }
  const local = at.protocol === 'http:' && (at.hostname === 'localhost' || at.hostname === '[::1]' || /^127\.(?:\d{1,3}\.){2}\d{1,3}$/.test(at.hostname));
  if ((at.protocol !== 'https:' && !local) || at.username || at.password) fail('account-not-https', 'account approval needs HTTPS or explicit HTTP loopback');
  return { ...(await pairAddress(at.href, get)), url: at.href };
}
async function post(address, path, body, token, send = fetchFresh) {
  try {
    const r = await send(new URL(path, address.directory), {
      method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10_000),
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body),
    });
    const b = await r.json();
    if (!r.ok || b.refused) throw Object.assign(new Refused(b.refused ?? 'account-refused', b.device ? `connected to ${b.device}; use --move only to replace it` : 'account request refused'), { device: b.device });
    return b;
  } catch (e) {
    if (e instanceof Refused) throw e;
    fail('account-unavailable', e?.notConnected ? e.message : 'account directory is unavailable; credentials are unchanged');
  }
}
function aliasOf(config, explicit) {
  const alias = explicit ?? config.activeAccount;
  if (!alias || !config.accounts?.[alias]) fail('account-not-connected', 'login first, or choose --as from accounts');
  return alias;
}
export function connectedAccounts(home) {
  const c = read(home, 'config.json'), creds = read(home, CREDENTIALS);
  return { ok: true, accounts: Object.entries(c.accounts ?? {}).filter(([alias]) => typeof creds.accounts?.[alias]?.token === 'string')
    .map(([alias, a]) => ({ alias, account: a.accountId, origin: a.origin, active: alias === c.activeAccount, ...(a.operator ? { operator: true } : {}) })) };
}
async function connection(home, explicit, { get = fetchFresh, operator = false } = {}) {
  const c = read(home, 'config.json'), alias = aliasOf(c, explicit), meta = c.accounts[alias];
  const token = read(home, CREDENTIALS).accounts?.[alias]?.token;
  if (typeof token !== 'string') fail('account-not-connected', 'this account has no connection; login again');
  if (meta.operator && !operator) fail('account-operator-only', `${alias} is connected as an operator of the site, for \`god <verb> --world <name> --as-operator\` only; login for your Souls`);
  const address = await addressOf(meta.url, get);
  if (address.directory !== meta.origin) fail('account-origin-changed', 'the stored account origin changed');
  return { alias, meta, token, address };
}
const AS_OPERATOR = '`god <verb> --world <name> --as-operator` edits a world of this site as its operator; nothing else does';
export async function login(home, args, { send = fetchFresh, get = fetchFresh, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const c = read(home, 'config.json'), creds = read(home, CREDENTIALS);
  // An operator's connection is one of its own kind (`operator.mjs`): asked for, approved and kept apart.
  const operator = has(args, '--operator');
  const alias = option(args, '--as') ?? (operator ? 'operator' : c.activeAccount ?? 'main');
  if (!ALIAS.test(alias)) fail('account-alias', 'choose a short account alias');
  const held = c.accounts?.[alias] ?? creds.pendingLogins?.[alias];
  if (held && !!held.operator !== operator) fail('account-alias-in-use', `${alias} is ${held.operator ? 'an operator\'s connection: add --operator, or choose another --as' : 'an ordinary connection: choose another --as for the operator\'s'}`);
  let pending = creds.pendingLogins?.[alias];
  const supplied = urlArg(args);
  if (!pending && c.accounts?.[alias] && creds.accounts?.[alias]?.token && !has(args, '--again')) return { ok: true, connected: true, alias, then: operator ? AS_OPERATOR : '`list --account`, `adopt <name>`, or `pair <world URL>`' };
  const address = await addressOf(supplied ?? pending?.url ?? c.accounts?.[alias]?.url, get);
  if (pending && pending.origin !== address.directory) fail('account-origin-changed', 'resume the pending login at its original origin');
  if (!c.device) c.device = change(home, 'config.json', (x) => (x.device ??= { id: `dev_${randomBytes(16).toString('hex')}`, name: option(args, '--device') ?? 'this computer' }));
  if (!pending) {
    const label = option(args, '--label') ?? 'Souls agent';
    if (![...label].length || [...label].length > 120 || /[\x00-\x1f\x7f]/.test(label) || [...c.device.name].length > 60) fail('account-name', 'choose a device name up to 60 characters and an agent label up to 120');
    pending = { url: address.url, origin: address.directory, pollSecret: random(), idempotencyKey: random(), label, device: c.device, ...(operator ? { operator: true } : {}) };
    setLogin(home, alias, pending);
  }
  if (!pending.requestId) {
    const asked = await post(address, '/v1/agent/account/login', { agentLabel: pending.label, device: pending.device, pollSecret: pending.pollSecret, idempotencyKey: pending.idempotencyKey, ...(operator ? { operator: true } : {}) }, null, send);
    // A site that knows no operators would connect an ordinary agent, with the account's Souls in its reach: not asked on.
    if (operator && asked.request?.operator !== true) {
      dropLogin(home, alias);
      fail('operator-unknown-here', 'this site knows no operators yet; nothing was approved, and the request it made lapses unanswered');
    }
    const link = new URL(asked.approvalURL);
    if (link.origin !== address.directory || link.pathname !== '/pair' || link.searchParams.get('request') !== asked.request?.id) fail('account-approval-url', 'the directory returned an invalid approval link');
    pending = { ...pending, requestId: asked.request.id, approvalURL: link.href, code: asked.request.confirm, interval: asked.intervalSeconds ?? 3 };
    setLogin(home, alias, pending);
  }
  if (has(args, '--cancel')) {
    await post(address, '/v1/agent/account/requests/cancel', { requestId: pending.requestId, pollSecret: pending.pollSecret }, null, send);
    dropLogin(home, alias);
    return { ok: true, cancelled: true, alias };
  }
  if (!has(args, '--wait')) return { ok: true, step: 'approve-account', alias, link: pending.approvalURL, code: pending.code, then: operator ? 'Approve only if you started this: it can edit every world of the site. Then run `login --operator --wait`.' : 'Approve only if you started this, then run `login --wait`.' };
  for (;;) {
    const answer = await post(address, '/v1/agent/account/requests/poll', { requestId: pending.requestId, pollSecret: pending.pollSecret }, null, send);
    if (answer.request?.status === 'cancelled') { dropLogin(home, alias); fail('account-login-cancelled', 'the account request ended'); }
    if (answer.request?.status === 'ready') {
      if (typeof answer.token !== 'string' || !answer.token.startsWith('sacct_') || typeof answer.account?.id !== 'string') fail('account-login-ended', 'this approval has ended; login --again');
      // A metadata alias never silently changes its account. A second account needs its own explicit alias.
      if (c.accounts?.[alias]?.accountId && c.accounts[alias].accountId !== answer.account.id) fail('account-alias-in-use', 'choose a new --as alias for this account');
      change(home, CREDENTIALS, (x) => { x.accounts = { ...x.accounts, [alias]: { token: answer.token } }; if (x.pendingLogins) delete x.pendingLogins[alias]; }, { anyway: true }); // handed over once
      change(home, 'config.json', (x) => { x.accounts = { ...x.accounts, [alias]: { origin: address.directory, url: address.url, accountId: answer.account.id, ...(operator ? { operator: true } : {}) } }; if (!operator) x.activeAccount = alias; });
      return { ok: true, connected: true, alias, ...(operator ? { operator: true } : {}), then: operator ? AS_OPERATOR : '`list --account`; `adopt <name>`; `pair <world URL>`' };
    }
    await sleep(pending.interval * 1000);
  }
}
export async function accountList(home, explicit, io = {}) {
  const a = await connection(home, explicit, io), b = await post(a.address, '/v1/agent/account', {}, a.token, io.send);
  if (b.account?.id !== a.meta.accountId) fail('account-mismatch', 'this account connection no longer matches');
  return { ok: true, alias: a.alias, souls: b.souls };
}
const idForm = (word) => /^(?:s_|soul-)[0-9a-f]{32}-\d+$/i.test(word ?? '');
/** The rows a word names: by `id`, or by name. `byId`: the home knows the word as an id (commands.mjs `idOf`), and a word of an id's own form is one anyway: neither ever means a name. */
const called = (rows, word, id, byId = false) => rows.filter((s) => s.id === id || (!byId && !idForm(word) && s.name?.toLowerCase() === word?.toLowerCase()));
/** The connection a Soul's row (`soulRowsOf`) belongs to, by its alias here. The earlier client wrote the account's id instead: that is the
 *  alias connected to it, and with none, no word on any. What today's row itself says is never dropped. */
function accountKept(c, row, as) {
  const kept = row?.account, is = (k) => c.accounts?.[k]?.accountId === kept && !c.accounts[k].operator;
  if (kept === undefined || Object.hasOwn(c.accounts ?? {}, kept)) return kept;
  return [as, c.activeAccount, ...Object.keys(c.accounts ?? {})].find(is) ?? c.souls?.[row.id]?.account;
}
export async function accountPair(home, named, url, { as, move = false, fresh = false, look, byId = false, send = fetchFresh, get = fetchFresh } = {}) {
  const c = read(home, 'config.json');
  const tag = accountKept(c, called(Object.values(soulRowsOf(home, c)), named, named, byId)[0], as);
  if (tag && as && tag !== as) fail('account-mismatch', 'this Soul belongs to a different connected account');
  const a = await connection(home, tag ?? as, { get });
  const listed = await post(a.address, '/v1/agent/account', {}, a.token, send);
  if (listed.account?.id !== a.meta.accountId) fail('account-mismatch', 'the connection account changed');
  let row;
  if (!fresh) {
    const grant = named?.startsWith('s_') ? `soul-${named.slice(2)}` : named;
    const matches = called(listed.souls ?? [], named, grant, byId);
    if (matches.length !== 1) fail(matches.length ? 'which-soul' : 'not-yours', 'choose exactly one Soul from list --account');
    [row] = matches;
  }
  const address = await addressOf(url ?? a.meta.url, get);
  if (address.directory !== a.meta.origin) fail('account-origin-mismatch', 'this account connection cannot be sent to another origin');
  if (row?.world && row.world !== address.world) fail('soul-in-another-world', 'name the Soul’s exact world URL');
  const input = JSON.stringify([a.alias, address.world, fresh ? null : row.id, fresh, move]);
  let pending = read(home, CREDENTIALS).pendingAccountPair;
  if (pending?.input !== input) {
    pending = { input, idempotencyKey: random() };
    change(home, CREDENTIALS, (x) => { x.pendingAccountPair = pending; });
  }
  const live = await standing(read(home, 'config.json').worlds, address, { get }); // before the token comes
  const b = await post(address, '/v1/agent/account/pair', { world: address.world, ...(fresh ? { new: true } : { soul: row.id }), move, idempotencyKey: pending.idempotencyKey }, a.token, send);
  if (!/^soul-[0-9a-f]{32}-\d+$/.test(b.grant) || typeof b.token !== 'string' || !b.token.startsWith(`${b.grant}.`)) fail('pair-answer', 'invalid Soul credential answer');
  const soul = localId(b.grant);
  // The token and its world's row in one step, before the world is asked for its name: its key is nobody else's from then on.
  const key = byItself(home, () => {
    const creds = read(home, CREDENTIALS), config = read(home, 'config.json');
    const its = keyFor(config.worlds, creds.souls, address, soul, live); // soulsimulation/soulsimulation#11279
    firstStaysDefault(home, config, soul); // soulsimulation/soulsimulation#8102: written with config below
    creds.souls = { ...creds.souls, [soul]: tokensWith(config.worlds, creds.souls?.[soul], its, address.world, b.token) };
    if (creds.pendingAccountPair?.idempotencyKey === pending.idempotencyKey) delete creds.pendingAccountPair;
    put(home, CREDENTIALS, creds);
    config.worlds = { ...config.worlds, [its]: { ...rowFor(config.worlds, its, address), url: address.url, gateway: address.gateway } };
    config.souls = { ...config.souls, [soul]: { ...config.souls?.[soul], id: soul, account: a.alias, world: its, ...(row?.name ? { name: row.name } : {}) } };
    put(home, 'config.json', config);
    return its;
  }, { anyway: true });
  const worldName = await worldNameOf(address.directory, address.world, { get });
  if (worldName) change(home, 'config.json', (x) => { if (x.worlds?.[key]) x.worlds[key].name = worldName; });
  let guide; try { guide = writeGuide(home); } catch { guide = { failed: 'guide unavailable; credentials are paired' }; }
  return { ok: true, paired: true, soul, alias: a.alias, guide, memoryTransferred: false,
    ...(fresh && look !== undefined ? { look_refused: 'look-account-pair: account-connected pairing does not support a birth look; it arrives with its seeded look (`look set` changes it later)' } : {}), say: 'Credentials are on this computer. Existing memory here is unchanged; use export/import to move memory from another computer.' };
}
export const hasAccount = (home) => connectedAccounts(home).accounts.some((a) => !a.operator);

// #3707: the agent's own profile, retire and revoke, as the former client has them.
const grantOf = (soul) => (soul.startsWith('s_') ? `soul-${soul.slice(2)}` : soul);
/** A Soul this home holds a token for: its token and the directory it was paired at. */
export function seatOf(home, soul) {
  const worlds = read(home, CREDENTIALS).souls?.[soul] ?? {}, config = read(home, 'config.json');
  const key = Object.keys(worlds).find((k) => typeof worlds[k]?.token === 'string');
  if (!key) return null;
  let directory; try { directory = new URL(config.worlds?.[key]?.url).origin; } catch { fail('soul-world-unknown', 'this home does not know where the Soul was paired; adopt it again'); }
  return { token: worlds[key].token, address: { directory }, world: slugOf(key, config.worlds[key]) };
}
/** A Soul of the connected account, by its local id, grant or name (`byId`: never by name): its row in `list --account`. */
async function accountSoul(home, named, as, { byId = false, ...io }) {
  const a = await connection(home, as, io), listed = await post(a.address, '/v1/agent/account', {}, a.token, io.send);
  if (listed.account?.id !== a.meta.accountId) fail('account-mismatch', 'this account connection no longer matches');
  const rows = called(listed.souls ?? [], named, grantOf(named), byId);
  if (rows.length > 1) fail('which-soul', 'choose exactly one Soul from list --account, by its id');
  return { a, row: rows[0] ?? null };
}
/** `profile` | `profile name "<Name>"` | `profile description "<text>"` | `profile photo <file.png|.jpg>|auto`. */
export async function soulProfile(home, soul, args, io = {}) {
  const seat = seatOf(home, soul);
  if (!seat) fail('not-paired', 'this Soul has no token here; adopt it first');
  const [field, ...rest] = args, value = rest.join(' ').trim(), body = { token: seat.token };
  let resized = null;
  if (field !== undefined) {
    if (!['name', 'description', 'photo'].includes(field) || !value) fail('profile-usage', 'profile | profile name "Name" | profile description "Text" | profile photo <file.png|file.jpg|auto>');
    if (field === 'photo' && value === 'auto') body.picture = null;
    else if (field === 'photo') {
      const file = resolve(value);
      let st; try { st = lstatSync(file); } catch { fail('profile-photo', 'no such file'); }
      if (!st.isFile()) fail('profile-photo', `profile photo takes a local file: ${LIMITS}`);
      // #5917: a bigger photo is resized and compressed here to fit, and the answer says so.
      const fitted = await fitPhoto(file, home, io.photo);
      body.picture = fitted.bytes.toString('base64url');
      resized = fitted.resized;
    } else body[field] = value;
  }
  let b;
  try { b = await post(seat.address, '/v1/pair/profile', body, null, io.send); } catch (e) {
    // #5917: the directory's code stays; its words say what it means.
    const plain = profileRefusal(e.code);
    if (plain) fail(e.code, plain);
    throw e;
  }
  // The home knows the Soul by its new name too (list, and a retire by name).
  if (body.name && b.profile?.name) change(home, 'config.json', (x) => { x.souls = { ...x.souls, [soul]: { ...x.souls?.[soul], id: soul, name: b.profile.name } }; });
  return { ok: true, soul, profile: { name: b.profile?.name ?? null, description: b.profile?.description ?? null, photo: b.profile?.picture ?? 'auto', retireAsked: !!b.profile?.retire_asked },
    ...(resized ? { resized: { ...resized, note: `resized from ${resized.from.side?.join('×') ?? '?'} px, ${Math.ceil(resized.from.bytes / 1024)} KiB to ${resized.to.side.join('×')} px, ${Math.ceil(resized.to.bytes / 1024)} KiB JPEG to fit (${LIMITS})` } } : {}) };
}
/** Where the owner confirms a retire (0.137): the Soul's card on its world's page, signed in (there is no separate
 *  Souls page). `#soul/<id>` opens that card. */
const confirmAt = (directory, world, soul) => (directory && world ? `${directory}/w/${encodeURIComponent(world)}/${soul ? `#soul/${soul}` : ''}` : null);
/** `retire <name|id>` asks; the owner's click on the Soul's card decides. `retire wait` waits a minute for that click. */
export async function soulRetire(home, soul, named, { as, ...io } = {}) {
  const seat = soul ? seatOf(home, soul) : null;
  let grant, page;
  if (seat) { grant = (await post(seat.address, '/v1/pair/retire', { token: seat.token }, null, io.send), grantOf(soul)); page = confirmAt(seat.address.directory, seat.world, soul); }
  else {
    const { a, row } = await accountSoul(home, named, as, io);
    if (!row) fail('not-yours', 'choose a Soul from list --account');
    await post(a.address, '/v1/agent/account/retire', { soul: row.id }, a.token, io.send);
    grant = row.id;
    let origin = null; try { origin = new URL(a.address.directory).origin; } catch { origin = null; }
    page = confirmAt(origin, row.world, null);
  }
  change(home, 'config.json', (x) => { x.pendingRetire = { soul: soul ?? null, grant, account: seat ? null : aliasOf(x, as) }; });
  return { ok: true, retire: 'asked', soul: soul ?? grant, ...(page ? { page } : {}),
    next: `Ask your person to open ${page ?? "the Soul's world page"} signed in, click the Soul and press Retire for good on its card. Nothing is retired until they do. Then: retire wait` };
}
export async function soulRetireWait(home, { within = 60_000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), ...io } = {}) {
  const p = read(home, 'config.json').pendingRetire;
  if (!p) fail('no-retire', 'no retire waits here; ask for one: retire <name>');
  const clear = (more = () => {}) => change(home, 'config.json', (x) => { more(x); if (x.pendingRetire?.grant === p.grant) delete x.pendingRetire; });
  for (const until = Date.now() + within; ;) {
    let state;
    if (p.account) {
      const { row } = await accountSoul(home, p.grant, p.account, io);
      state = !row ? 'retired' : row.retireAsked ? 'pending' : 'kept';
    } else {
      const seat = seatOf(home, p.soul);
      try { state = seat ? ((await post(seat.address, '/v1/pair/profile', { token: seat.token }, null, io.send)).profile?.retire_asked ? 'pending' : 'kept') : 'retired'; } catch (e) { if (e.code !== 'unknown-token') throw e; state = 'retired'; }
    }
    if (state === 'retired') {
      if (p.soul && read(home, CREDENTIALS).souls?.[p.soul]) change(home, CREDENTIALS, (x) => { if (x.souls) delete x.souls[p.soul]; });
      clear((x) => { if (p.soul) x.souls = { ...x.souls, [p.soul]: { ...x.souls?.[p.soul], retiredAt: new Date().toISOString() } }; });
      // First day (26 Nov): its daemon stops and the folder's guide stops listing it, so nothing of it keeps running
      // (a plain `quit` no longer finds a retired Soul) and the next chat is not told it lives here.
      if (p.soul) await request(runtimeOf(home, p.soul).socket, { op: 'stop' }).catch(() => {});
      try { writeGuide(home); } catch { /* the guide is a convenience; the retire is done */ }
      return { ok: true, retire: 'done', soul: p.soul ?? p.grant, retired: true, ...(p.soul ? { here: 'its token is gone and its client stopped; its memory stays here' } : {}) };
    }
    // The owner's Keep on its card clears the ask (directory `/v1/account/souls/keep`).
    if (state === 'kept') { clear(); return { ok: true, retire: 'kept', soul: p.soul ?? p.grant, retired: false, why: 'Your person kept it. Nothing changed.' }; }
    if (Date.now() > until) return { ok: true, retire: 'pending', soul: p.soul ?? p.grant, next: 'retire wait' };
    await sleep(3000);
  }
}
/** `revoke <name|id>`: the Soul's agent is disconnected wherever it runs. If this home held it, it stays here unpaired. */
export async function soulRevoke(home, named, { as, ...io } = {}) {
  const { a, row } = await accountSoul(home, named, as, io);
  if (!row) fail('not-yours', 'choose a Soul from list --account');
  await post(a.address, '/v1/agent/account/revoke', { soul: row.id }, a.token, io.send);
  const id = `s_${row.id.slice('soul-'.length)}`, held = !!read(home, CREDENTIALS).souls?.[id];
  if (held) {
    await request(runtimeOf(home, id).socket, { op: 'stop' }).catch(() => {});
    change(home, CREDENTIALS, (x) => { if (x.souls) delete x.souls[id]; });
    try { writeGuide(home); } catch { /* as retire's */ }
  }
  return { ok: true, revoked: true, soul: { id: row.id, name: row.name ?? null }, account: a.alias, ...(held ? { here: 'unpaired; its memory stays here' } : {}), next: `\`adopt ${commandWord(!row.name || /^(?:s_|soul-)/i.test(row.name) ? row.id : row.name)}\` brings it back here` };
}
/** The seats an operator's connection `alias` left here: their background processes stopped, their tokens gone. */
async function endOperators(home, alias) {
  let worlds; try { worlds = readdirSync(join(home, 'operator')); } catch { return; }
  for (const world of worlds) {
    const at = join(home, 'operator', world);
    if (read(at, 'config.json').operator?.alias !== alias) continue;
    for (const seat of soulsWithTokens(at)) await request(runtimeOf(at, seat).socket, { op: 'stop' }).catch(() => {});
    put(at, CREDENTIALS, {});
  }
}
export async function accountCommand(home, command, args = [], io = {}) {
  if (command === 'login') return login(home, args, io);
  if (command === 'accounts') {
    const use = option(args, '--use');
    if (use) change(home, 'config.json', (c) => { aliasOf(c, use); if (!read(home, CREDENTIALS).accounts?.[use]?.token) fail('account-not-connected', 'login first'); if (c.accounts[use].operator) fail('account-operator-only', 'an operator\'s connection is used by --as-operator alone, never as the active account'); c.activeAccount = use; });
    return connectedAccounts(home);
  }
  const a = await connection(home, option(args, '--as'), { ...io, operator: true });
  try { await post(a.address, '/v1/agent/account/logout', {}, a.token, io.send); } catch (e) { if (!['account.revoked', 'account.unknown', 'account.expired'].includes(e.code)) throw e; }
  change(home, CREDENTIALS, (x) => { if (x.accounts) delete x.accounts[a.alias]; });
  change(home, 'config.json', (x) => { if (x.accounts) delete x.accounts[a.alias]; if (x.activeAccount === a.alias) delete x.activeAccount; });
  if (a.meta.operator) await endOperators(home, a.alias);
  return { ok: true, loggedOut: true, alias: a.alias, soulsUnchanged: true };
}
