// souls#6413: the start page (`instructions.md`, as a world serves it) is for a person who never reads a command. It
// is short, it holds the first message (help-text.mjs FIRST_MESSAGE) and tells the agent to show no command, and an
// agent that follows it from an empty home folder runs four commands and its person presses one button.
//
// The agent here is a script: it reads the built page from a stand-in world address, takes its commands from the
// page's own text, fills `<world>` and `<Name>`, and runs each as its program and words (no shell) with its own home
// folder. The address serves the built files (build.mjs), the world's bootstrap and a directory's pairing calls; the
// person's click on the card is the directory's answer turning to approved. No world program runs.
// With SOULS_FIRST_OUT=<file> the transcript (each command, its exit and its answer) is written there.

import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { FIRST_MESSAGE, SHAPE } from '../src/cli/help-text.mjs';
import { PAIR_ANSWER_MOST } from '../src/cli/souls.mjs';
import { SANDBOX_MESSAGE } from '../src/daemon/allow-ask.mjs';
import { build } from './build.mjs';
import { removeDir } from '../tools/lib/remove.mjs';

/** The page's most bytes as served, its stamps filled (souls#6413 A1). */
const PAGE_MOST = 5000;
/** The page and both pairing answers together: all an agent reads before its Soul's first act (A5). */
const FIRST_ACT_MOST = 6300;
/** The one fetch, once on a computer (souls#6415). */
const FETCH = 'curl -fsS --create-dirs -o ~/.souls/soul.mjs <world>/soul.mjs';

const library = process.env.SOULS_REPLICA_PKG;
const dir = mkdtempSync(join(tmpdir(), 'souls-6413-'));
const out = join(dir, 'served');
const grant = `soul-${'ab'.repeat(16)}-0`, id = `s_${'ab'.repeat(16)}-0`;
const state = { clicked: false, delivered: false, requests: [], fetched: [] };
let server, world, page;
const homes = [];

before(async () => {
  // stamped as a release stamps it: a version and the full commit
  build({ out, version: '2.5.0', commit: 'c'.repeat(40), ...(library ? { pkg: library } : {}) });
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const path = new URL(req.url, 'http://x').pathname;
      const json = (v) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(v)); };
      if (req.method === 'POST' && path === '/v1/pair/request') {
        state.requests.push(JSON.parse(body));
        return json({ code: 'BCDF-GHJK', link: `http://127.0.0.1:${server.address().port}/pair?code=1`, interval: 1 });
      }
      if (req.method === 'POST' && path === '/v1/pair/poll') {
        if (!state.clicked) return json({ pending: 'authorization_pending' });
        if (state.delivered) return json({ refused: 'delivered' });
        state.delivered = true;
        return json({ token: `${grant}.${'cd'.repeat(32)}`, grant });
      }
      if (path === '/w/eden/v1/bootstrap') return json({ world: 'eden', directory: '/', gateway: '/w/eden/v2/ws' });
      if (path === '/w/eden/v1/config') return json({ worldName: 'Eden', soulClient: JSON.parse(readFileSync(join(out, 'soul-client.json'), 'utf8')) });
      const name = path.startsWith('/w/eden/') ? path.slice('/w/eden/'.length) : null;
      if (name && /^[\w.-]+$/.test(name) && existsSync(join(out, name))) { state.fetched.push(name); return res.end(readFileSync(join(out, name))); }
      res.statusCode = 404;
      res.end('{}');
    });
  });
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
  // the page's own rule: `<world>` is the page's address without its last part
  const address = `http://127.0.0.1:${server.address().port}/w/eden/instructions.md`;
  world = address.slice(0, address.lastIndexOf('/'));
  page = await (await fetch(address)).text();
});
after(async () => {
  for (const home of homes) await sh(home, dir, `${SHAPE} quit`).catch(() => {});
  server?.closeAllConnections();
  server?.close();
  await removeDir(dir);
});

/** A page's command line as a program and its words: quotes taken off, `~/` the person's home folder. Only the two
 *  programs the page names are run, and never through a shell: nothing in a line is read as shell syntax. */
function words(home, line) {
  const [program, ...args] = [...line.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2])
    .map((w) => (w.startsWith('~/') ? join(home, w.slice(2)) : w));
  if (program !== 'node' && program !== 'curl') throw new Error(`the page names a program this agent does not run: ${program}`);
  return { file: program === 'node' ? process.execPath : 'curl', args };
}

/** One command line of the page, run as an agent's app runs it, with `home` as the person's home folder: its exit,
 *  answers and stderr. */
function sh(home, cwd, line, { onErr } = {}) {
  return new Promise((ok, fail) => {
    const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, BRAIN_MODE: 'fake', ...(process.env.SYSTEMROOT ? { SYSTEMROOT: process.env.SYSTEMROOT } : {}),
      ...(library ? { SOULS_REPLICA_PKG: library } : {}) };
    const { file, args } = words(home, line);
    const p = spawn(file, args, { cwd, env, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '', err = '';
    p.on('error', fail);
    p.stdout.on('data', (d) => { text += d; });
    p.stderr.on('data', (d) => { err += d; onErr?.(err); });
    p.on('close', (status) => ok({ line, status, text, err, answer: text.trim().split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)).at(-1) ?? null }));
  });
}

test('A1, A2: the page is at most 5,000 bytes as served, holds the first message, and shows the person no command', () => {
  assert.ok(Buffer.byteLength(page) <= PAGE_MOST, `the served page is ${Buffer.byteLength(page)} bytes, over ${PAGE_MOST}`);
  assert.doesNotMatch(page, /\{\{/, 'every stamp is filled');
  const paragraphs = FIRST_MESSAGE.split('\n\n');
  assert.equal(paragraphs.length, 2);
  for (const p of paragraphs) assert.ok(page.includes(`> ${p}\n`), `the page holds the first message: ${p.slice(0, 40)}…`);
  assert.match(page, /Show no command unless they ask for the details\./);
  assert.match(page, /Being asked for a Soul is not yet that yes\./);
  for (const [gone, why] of [[/\bcd\s/, 'no folder to change to'], [/mkdir/, 'no folder to make'], [/shasum|sha256sum/, 'no check command'],
    [/word for word/i, 'no command shown word for word'], [/\b[0-9a-f]{64}\b/, 'no hash on the page'], [/\baway\b/i, 'no away mode on the first day']]) {
    assert.doesNotMatch(page, gone, why);
  }
  // The message is for a person: no command, no file name, no path, and it ends with the question.
  assert.doesNotMatch(FIRST_MESSAGE, /\bnode\b|curl|\.mjs|~\/|--\w|[{}$|]/, 'the first message shows no command');
  assert.match(FIRST_MESSAGE, /Shall I go ahead\?$/);
});

test('soulsimulation#10892: an app with a sandbox asks its one question before anything runs, inside or outside', () => {
  const said = `\n> ${SANDBOX_MESSAGE}\n`, at = page.indexOf(said);
  assert.ok(at > 0 && page.indexOf(said, at + 1) < 0, 'the page holds the question, once');
  assert.ok(at < page.indexOf('```sh') && at > page.indexOf('Shall I go ahead?'), 'before the first command, after the message for an app without one');
  assert.match(page.slice(0, at), /in a sandbox \([^)]+\), say this\ninstead, .*Before their yes run nothing: a try inside fails/s);
  assert.match(page.slice(at), /outside the sandbox, the way your app\noffers, and do not ask this again; for anything beyond it, ask first\. No such way: say so, and stop\./);
  // no second folder for a sandboxed app: the login would lie in the chat's own folder
  assert.deepEqual(page.split('\n\n').filter((p) => /`\.souls\/soul\.mjs`/.test(p)).map((p) => p.slice(0, 20)), ['A chat in the cloud ']);
  assert.match(page, /- `client-blocked`: the sandbox kept it\. Unless they said yes to its `ask` in this chat, put it to them as it\n  stands, and wait\./);
  assert.match(page, /"Go ahead, no listener"/);
  assert.match(page, /No listener: add `--no-listener` beside `--wait`\./, 'a yes without the listener is as easy as one with it');
});

test('A3: the first command is the pairing call, alone; the one fetch follows it', () => {
  // every command's shape is src/cli/shape.test.mjs's check, on this page too; the stamps add none (A2 above)
  const blocks = [...page.matchAll(/^```sh\n([\s\S]*?)^```/gm)].map((m) => m[1].trim());
  assert.deepEqual(blocks, [`${SHAPE} pair <world> --name "<Name>"`]);
  // soulsimulation/soulsimulation#11909: the page's mark goes with the call, in quotes (a shell reads a bare `?`)
  assert.ok(page.includes('- This page\'s address ends in `?for=…`: write `pair "<world>?for=…"`'), 'the mark of the page the text came from');
  assert.ok(page.includes(`\`${FETCH}\``), 'the one fetch, once on a computer');
  assert.ok(page.indexOf(FETCH) > page.indexOf(blocks[0]), 'the fetch comes after the call, for a computer with no client');
  assert.deepEqual([...page.matchAll(/\bnode\s+(\S+)/g)].map((m) => m[1]).filter((f) => f !== '~/.souls/soul.mjs'), [], 'one program, one place');
});

test('soulsimulation#12300: a person who came with one sentence gets the link before any wait, and an agent that runs no programs knows the other way', () => {
  // the command ends at once with them, so an app that shows output only at the end hides nothing; the wait is the next one
  assert.match(page, /```\n\nIt ends at once with a `link` and a `code`\. Give them both, whole, in a message of your own: they may have no page\nopen\. Then run the same command with `--wait`/);
  assert.match(page, /- Exit 2: no answer yet\. Give them the link again; run it again\./);
  assert.ok(FIRST_MESSAGE.includes('press Approve, on your <World> page or at the link I give you.'));
  const other = page.indexOf('You can\'t run programs? Say so, give them this site\'s `/docs/chat-apps` instead, and stop.');
  assert.ok(other > 0 && other < page.indexOf('## 1.'), 'before anything is asked of the person');
});

test('soulsimulation#12300: a yes without the listener goes where the page puts it: beside --wait, which the program takes; the first call refuses it', async () => {
  const home = join(dir, 'quiet'), chat = join(home, 'notes');
  mkdirSync(chat, { recursive: true });
  homes.push(home);
  const fill = (line) => line.replaceAll('<world>', world).replaceAll('<Name>', 'Fern');
  const call = fill(/^```sh\n([\s\S]*?)^```/m.exec(page)[1].trim());
  const [, flag, beside] = /No listener: add `(--[\w-]+)` beside `(--[\w-]+)`\./.exec(page);
  assert.equal((await sh(home, chat, fill(/`(curl [^`]+)`/.exec(page)[1]))).status, 0);
  const alone = await sh(home, chat, `${call} ${flag}`);
  assert.deepEqual([alone.status, alone.answer.code, state.requests.length], [1, 'pair-usage', 0], alone.text + alone.err);
  const asked = await sh(home, chat, call);
  assert.deepEqual([asked.status, asked.answer.step], [0, 'approve'], asked.text + asked.err);
  state.clicked = true;
  const done = await sh(home, chat, `${call} ${beside} ${flag}`);
  assert.deepEqual([done.answer.step, 'listen' in done.answer, state.requests.length], [library ? 'started' : 'not-started', false, 1], done.text + done.err);
  Object.assign(state, { clicked: false, delivered: false, requests: [], fetched: [] });
});

test('A4, A5: an agent that follows the page from an empty home folder: the call, the fetch, the call, its wait, one click; again from another folder, one call', async (t) => {
  const home = join(dir, 'person'), chat = join(home, 'projects', 'notes'), other = join(dir, 'another-chat');
  for (const f of [chat, other]) mkdirSync(f, { recursive: true });
  homes.push(home);
  const fill = (line) => line.replaceAll('<world>', world).replaceAll('<Name>', 'Fern');
  const call = fill(/^```sh\n([\s\S]*?)^```/m.exec(page)[1].trim());
  const fetchLine = fill(/`(curl [^`]+)`/.exec(page)[1]);
  const ran = [];
  const run = async (cwd, line, opts) => { const r = await sh(home, cwd, line, opts); ran.push(r); return r; };

  // 1. The call: Node cannot find the file, which is how the agent learns this computer has no client yet.
  const first = await run(chat, call);
  assert.notEqual(first.status, 0);
  assert.match(first.err, /Cannot find module/);
  // 2. The one fetch.
  const fetched = await run(chat, fetchLine);
  assert.equal(fetched.status, 0, fetched.err);
  assert.deepEqual(readdirSync(join(home, '.souls')), ['soul.mjs']);
  assert.deepEqual(readdirSync(home).sort(), ['.souls', 'projects'], 'souls#8099: no new visible folder in the home folder');
  // 3. The same call: it ends with the link and the code, which the agent gives its person; nothing runs yet.
  const asked = await run(chat, call);
  assert.deepEqual([asked.status, asked.answer.step, asked.answer.link, asked.answer.code], [0, 'approve', `${new URL(world).origin}/pair?code=1`, 'BCDF-GHJK'], asked.text + asked.err);
  assert.match(asked.answer.say, /in a message of your own: they may have no page open\. .*Then run `node \S+soul\.mjs pair \S+ --name "Fern" --wait`: it waits/);
  // 4. The same with --wait, for the same request; the person presses Approve by then.
  const second = await run(chat, `${call} --wait`, { onErr: (err) => { if (/"step":"approve"/.test(err)) state.clicked = true; } });
  assert.deepEqual(readdirSync(chat), [], 'nothing is written in the chat\'s folder');
  assert.deepEqual([state.requests.length, state.requests[0].name], [1, 'Fern'], 'one request, one card');
  assert.deepEqual(ran.map((r) => r.line), [call, fetchLine, call, `${call} --wait`], 'four commands');
  const transcript = () => ran.map((r) => ({ folder: r === ran[4] ? 'another chat' : 'the chat', command: r.line.replaceAll(world, '<world>'), exit: r.status,
    answer: r.answer && JSON.parse(JSON.stringify(r.answer).replaceAll(world.replace('/w/eden', ''), '<site>')), ...(r.answer ? {} : { stderr: r.err.trim().split('\n').find((l) => /Cannot find module/.test(l))?.replace(/'[^']*'/, "'~/.souls/soul.mjs'") ?? '' }) }));
  const write = () => { if (process.env.SOULS_FIRST_OUT) writeFileSync(process.env.SOULS_FIRST_OUT, JSON.stringify({ page: Buffer.byteLength(page), commands: transcript() }, null, 2) + '\n'); };
  if (!library) {
    // no library to start the Soul's client with (the kit is not here): the pairing itself is done, and said so
    write();
    assert.equal(second.answer?.step, 'not-started', second.text + second.err);
    return t.diagnostic('no library (SOULS_REPLICA_PKG): the Soul was approved, its client not started');
  }
  assert.equal(second.status, 0, second.text + second.err);
  // The page's state: step started, with what the page tells the agent to use.
  assert.deepEqual([second.answer.step, second.answer.soul, second.answer.name], ['started', id, 'Fern']);
  for (const k of ['say', 'see', 'next', 'listen', 'help']) assert.ok(k in second.answer, `the answer's ${k}, which the page names`);
  // the client names itself as it was run: `~/.souls/soul.mjs`, or that same file's whole path where the system gives no `~`
  assert.match(second.answer.help, /^node \S*\.souls[\\/]soul\.mjs help skill$/);
  // A5: all that was read before the first act.
  const read = Buffer.byteLength(page) + Buffer.byteLength(asked.text.trim()) + Buffer.byteLength(second.text.trim());
  assert.ok(Buffer.byteLength(second.text.trim()) <= PAIR_ANSWER_MOST);
  assert.ok(read <= FIRST_ACT_MOST, `${read} bytes read before the first act, over ${FIRST_ACT_MOST}`);

  // Again, from another chat's folder: one command, nothing fetched, nothing asked.
  const clients = state.fetched.filter((f) => f === 'soul.mjs').length;
  const again = await run(other, `${call} --wait`);
  write();
  assert.deepEqual([again.status, again.answer.step, again.answer.soul], [0, 'here', id], again.text + again.err);
  assert.equal(state.fetched.filter((f) => f === 'soul.mjs').length, clients, 'no fetch');
  assert.equal(state.requests.length, 1, 'nothing asked of the world');
  assert.deepEqual(readdirSync(other), []);
  t.diagnostic(`read before the first act: ${read} bytes (the page ${Buffer.byteLength(page)}, the answers ${Buffer.byteLength(asked.text.trim())} and ${Buffer.byteLength(second.text.trim())})`);
});
