#!/usr/bin/env node
// One way to look after one Soul, some or all (soulsimulation/soulsimulation#9535): one scripted session, no model, on
// the kit's own world programs. It starts with one Soul, gets a second while it waits, then two more, and the owner
// writes to each. It does what `help awake` says and knows nothing else: `next` in the background, `<name> turn` for each
// Soul that has a turn, `next` again. Counted: every command and every byte it reads, and the seconds from an owner's
// message to the answer that shows it in that Soul's turn. A Linux machine (the kit has world programs for it):
//
//   node tools/client-eval/director/one-way.mjs [--before <an older checkout of this repository>] [--out result.json]
//
// `--before` plays the same evening as the pages of 0.6.38 had it, on that checkout's client: a listener by name for the
// second Soul, then the director's page: `cast`, and `pending`, `direct` and `look` for each turn.
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stopThenRemove } from '../../../kit/share/v2/tools/teardown/stop.mjs';
import { isMain } from '../../lib/is-main.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const NAMES = ['Juniper', 'Mira', 'Bo', 'Wren'], SCOPE = '2b'.repeat(16);
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const secs = (ms) => Math.round(ms / 100) / 10;
const jsonLines = (out) => out.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));

/** What the session does: `now`, the one way; `before`, what the pages of 0.6.38 told it. */
const WAYS = {
  now: {
    pages: ['awake'], // read once, for one Soul and for four
    listeners: () => [['next']],
    async served({ r, turn }) {
      const last = r.lines.at(-1);
      const names = last?.kind === 'turns' ? last.turns.map((w) => w.replace(/ turn$/, '')) : [null];
      await Promise.all(names.map((name) => turn(name, async (run) => (await run('turn')).open ?? [])));
    },
  },
  before: {
    pages: ['awake', 'director', 'director-turn'],
    listeners: (n) => (n === 2 ? [['next'], ['next', '--soul', 'Mira']] : [['next']]), // the second Soul's pairing answer named its own
    async served({ r, turn, cmd, n }) {
      if (n > 2) await cmd(['cast']);
      const souls = [...new Set(r.lines.map((l) => l.soul).filter(Boolean))];
      await Promise.all(souls.map((id) => turn(id, async (run) => {
        const p = await run('pending');
        if (n > 2) { await cmd(['direct', id]); await run('look'); }
        return p.open ?? [];
      })));
    },
  },
};

export async function oneWay({ way = 'now', client = ROOT, bin = join(ROOT, 'kit/bin/linux-x64'), log = () => {} } = {}) {
  const W = WAYS[way], cli = join(client, 'src/cli/souls.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'souls-one-way-')), home = join(dir, '.souls');
  const env = { PATH: process.env.PATH, HOME: dir, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: process.env.SOULS_REPLICA_PKG ?? join(ROOT, 'kit/lib') };
  const cast = NAMES.map((name, k) => { const grant = `soul-${SCOPE}-${2 * (k + 1)}`; return { name, id: `s_one${name.toLowerCase()}`, grant, token: `${grant}.${randomBytes(32).toString('hex')}` }; });
  const procs = [], open = new Set(), counted = [], forms = new Set(), messages = [], says = [];
  let ended = false, members = 0;

  const start = (path, args, ready) => new Promise((ok, fail) => {
    const p = spawn(process.env[path.toUpperCase()] ?? join(bin, path), args, { stdio: ['ignore', 'pipe', 'pipe'] });
    procs.push(p);
    let out = '';
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; const m = ready?.exec(out); if (m) ok(m[1]); });
    p.on('exit', (c) => fail(new Error(`${path} ended (${c}): ${out.slice(-400)}`))); p.on('error', fail);
    if (!ready) ok(null);
  });
  const until = async (f, ms, what) => { for (const end = Date.now() + ms; ;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await sleep(50); } };
  const cmd = (words, { count = true } = {}) => new Promise((ok) => {
    const p = spawn(process.execPath, [cli, ...words], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    open.add(p);
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => {
      open.delete(p);
      if (count) { counted.push({ souls: members, words: words.join(' '), bytes: Buffer.byteLength(out) }); forms.add(words.map((w) => (cast.some((s) => s.name === w || s.id === w) ? '<name>' : w)).slice(0, 3).join(' ').replace(/ack .*/, 'ack')); }
      ok({ code, lines: jsonLines(out), out, err });
    });
  });

  // ---- the session ----
  /** One Soul's turn: what its first read shows is served, each message once. `null`: the home's one Soul. */
  const turn = async (name, read) => {
    const run = async (...words) => (await cmd(name === null ? words : [name, ...words])).lines.at(-1) ?? {};
    const shown = await read(run), at = Date.now();
    for (const m of shown) {
      const row = messages.find((x) => x.id === m.id);
      if (!row || row.turnAt) { if (!row) throw new Error(`a message nobody sent: ${JSON.stringify(m)}`); row.again = (row.again ?? 0) + 1; continue; }
      row.turnAt = at;
      const a = await run('ack', m.id, 'On it.', '--close', 'done');
      row.closed = a.ok !== false; row.closedAt = Date.now();
    }
  };
  const loops = new Map();
  const listen = (words) => {
    const key = words.join(' ');
    if (loops.has(key)) return;
    loops.set(key, (async () => {
      while (!ended) {
        const r = await cmd(words);
        if (ended) return;
        const last = r.lines.at(-1);
        if (last?.kind === 'turns') says.push(last.say);
        if (r.code === 0) await W.served({ r, turn, cmd, n: members });
        else if (r.code !== 3) { log(`${key} ended ${r.code}: ${r.out}${r.err}`); await sleep(500); }
      }
    })());
  };

  // ---- the owner ----
  /** `n` Souls live in the home from now on: pairing writes a Soul's token and starts its client. */
  const paired = async (n) => {
    const now = cast.slice(0, n);
    writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${gateway}/v2/ws` } }, souls: Object.fromEntries(now.map(({ id, name }) => [id, { name, world: 'local' }])) }));
    writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(now.map(({ id, token }) => [id, { local: { token } }])) }), { mode: 0o600 });
    for (const { id } of now.slice(members)) await until(async () => (await cmd(['status', '--soul', id], { count: false })).lines.at(-1)?.connected, 30_000, `${id} to sign in`);
    members = n;
    if (way === 'before' && n > 2) for (const p of open) p.kill('SIGTERM'); // the director's page: one listener for all, started anew
    for (const words of W.listeners(n)) listen(words);
    await sleep(5000); // what a person needs to turn to the page; a listener that waits takes the new Soul in by now
  };
  const write = async (who) => {
    const sent = await Promise.all(who.map(async ({ name, grant }) => {
      const at = Date.now(), put = await fetch(`http://${directory}/v1/mailbox/put`, { method: 'POST', body: JSON.stringify({ soul: grant, text: `${name}, how are you?` }) }).then((r) => r.json());
      const row = { id: put.id, name, souls: members, at }; messages.push(row); return row;
    }));
    await until(() => sent.every((m) => m.closedAt), 60_000, `the messages to ${who.map((w) => w.name).join(', ')} to be closed`).catch((e) => log(e.message));
    await sleep(1500);
  };

  let directory, gateway;
  try {
    const world = join(dir, 'w.sock'), tokens = join(dir, 'tokens.txt'), key = join(dir, 'mailbox.key');
    mkdirSync(home);
    writeFileSync(tokens, cast.map(({ grant, token }) => `${grant} ${createHash('sha256').update(token).digest('hex')}\n`).join(''));
    writeFileSync(key, randomBytes(32).toString('hex'), { mode: 0o600 });
    start('worldd', ['gateway-link', '--socket', world, '--lineage', randomBytes(16).toString('hex'), '--epoch', '1', '--rooms', '1', '--bodies', String(cast.length), '--no-measures']).catch((e) => log(String(e)));
    await until(() => { try { return statSync(world).isSocket(); } catch { return false; } }, 10_000, 'the world');
    directory = await start('directoryd', ['--listen', '127.0.0.1:0', '--public-url', 'http://127.0.0.1:1', '--store', join(dir, 'accounts.db'), '--test-sign-in', '--mailbox-key', key], /listening on (\S+)\n/);
    gateway = await start('gatewayd', ['--listen', '127.0.0.1:0', '--world', world, '--tokens', tokens, '--build', `1220${'ab'.repeat(32)}`, '--mailbox', directory, '--mailbox-key', key], /listening (\S+)\n/);
    await paired(1); await write(cast.slice(0, 1));
    await paired(2); await write(cast.slice(1, 2)); await write(cast.slice(0, 2));
    await paired(4); await write(cast.slice(3, 4)); await write(cast);
  } finally {
    ended = true;
    for (const { id } of cast.slice(0, members)) await cmd(['quit', '--soul', id], { count: false }).catch(() => {});
    for (const p of open) p.kill('SIGKILL');
    await stopThenRemove(procs, dir);
  }
  const page = (p) => statSync(join(client, `src/help/${p}.md`)).size, done = messages.filter((m) => m.turnAt), took = done.map((m) => m.turnAt - m.at).sort((a, b) => a - b);
  return {
    way, messages: messages.map(({ id: _id, at, turnAt, closedAt, ...m }) => ({ ...m, toTurnS: turnAt ? secs(turnAt - at) : null, toClosedS: closedAt ? secs(closedAt - at) : null })),
    lost: messages.length - done.length, forms: [...forms].sort(), listeners: loops.size,
    pages: Object.fromEntries(W.pages.map((p) => [p, page(p)])), pageBytes: W.pages.reduce((n, p) => n + page(p), 0),
    perSouls: [1, 2, 4].map((n) => { const c = counted.filter((x) => x.souls === n); return { souls: n, messages: messages.filter((m) => m.souls === n).length, commands: c.length, bytes: c.reduce((a, x) => a + x.bytes, 0) }; }),
    toTurnS: took.length ? { min: secs(took[0]), median: secs(took[Math.floor(took.length / 2)]), max: secs(took.at(-1)) } : null, says,
  };
}

if (isMain(import.meta.url)) {
  const arg = (n) => { const k = process.argv.indexOf(n); return k > 0 ? process.argv[k + 1] : null; }, log = (l) => console.error(l);
  const out = { now: await oneWay({ log }), ...(arg('--before') ? { before: await oneWay({ way: 'before', client: resolve(arg('--before')), log }) } : {}) };
  if (arg('--out')) writeFileSync(arg('--out'), JSON.stringify(out, null, 2));
  for (const r of Object.values(out)) {
    console.log(`\n${r.way}: ${r.messages.length} messages, ${r.lost} lost; message to its turn ${r.toTurnS?.min} to ${r.toTurnS?.max} s (median ${r.toTurnS?.median}); listeners ${r.listeners}; pages ${Object.keys(r.pages).join(', ')} (${r.pageBytes} bytes)`);
    for (const p of r.perSouls) console.log(`  ${p.souls} Soul${p.souls > 1 ? 's' : ' '}: ${p.messages} messages, ${p.commands} commands, ${p.bytes} bytes read`);
    console.log(`  commands: ${r.forms.join(' | ')}`);
    for (const s of r.says) console.log(`  "${s}"`);
  }
}
