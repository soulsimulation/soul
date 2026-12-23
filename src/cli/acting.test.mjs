// soulsimulation/soulsimulation#8283: in a home of several Souls every command's answer names the Soul that acted, and a
// command that names none never acts silently as the default. The case is #8136's rehearsal: a home of Juno (the
// default) and Pip, and a fresh chat of Pip's whose commands named no Soul. The program itself runs against a
// stand-in client on each Soul's own socket, in a new temporary home. No world, no model.
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { atSocket, runtimeOf } from '../home/home.mjs';
import { pageText } from '../help/pages.mjs';
import { runFast } from '../mcp/door.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const CLI = fileURLToPath(new URL('./souls.mjs', import.meta.url));
const JUNO = `s_${'ab'.repeat(16)}-1`, PIP = `s_${'ab'.repeat(16)}-2`;

/** A home of these Souls (the first its default), each with a stand-in client that keeps what it is asked. */
async function homeOf(t, names = { [JUNO]: 'Juno', [PIP]: 'Pip' }) {
  const dir = mkdtempSync(join(tmpdir(), 'acting-')), home = join(dir, '.souls'), asked = [], ids = Object.keys(names);
  t.after(() => removeDir(dir));
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { eden: { url: 'http://127.0.0.1:1/' } },
    souls: Object.fromEntries(ids.map((id) => [id, { name: names[id], world: 'eden' }])), ...(ids.length > 1 ? { default: JUNO } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(ids.map((id) => [id, { eden: { token: `soul-${id.slice(2)}.${'cd'.repeat(32)}` } }])) }), { mode: 0o600 });
  for (const id of ids) {
    const server = createServer((c) => {
      let buf = '';
      c.on('data', (d) => {
        buf += d;
        const k = buf.indexOf('\n');
        if (k < 0) return;
        const req = JSON.parse(buf.slice(0, k));
        asked.push({ soul: id, op: req.op });
        c.end(JSON.stringify(req.op === 'say' && req.words === 'refuse me' ? { ok: false, code: 'say-to-unknown', detail: 'nobody by that name' } : { ok: true }) + '\n');
      });
    });
    await new Promise((ok) => atSocket(runtimeOf(home, id).socket, (p) => server.listen(p, ok)));
    t.after(() => server.close());
  }
  return { dir, home, asked };
}
/** One command as a chat runs it: `{code, answer}`; `chat` is the app's id of the chat, `stdin` a hook's. */
const run = ({ dir, home }, words, { chat = null, stdin = '' } = {}) => new Promise((ok) => {
  const child = spawn(process.execPath, [CLI, ...words], { cwd: dir, env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, BRAIN_MODE: 'fake', ...(chat ? { CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: chat } : {}) } });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.on('close', (code) => ok({ code, out, answer: words[0] === 'hook' ? null : JSON.parse(out.trim().split('\n').at(-1)) }));
  child.stdin.end(stdin);
});
/** The owner's line, as the app hands it to the plugin's prompt hook. */
const ownerSays = (h, chat, prompt) => run(h, ['hook', 'prompt'], { stdin: JSON.stringify({ session_id: chat, hook_event_name: 'UserPromptSubmit', prompt }) });

test('the rehearsal: Pip\'s chat names no Soul; each answer says it was Juno, and how to name Pip', async (t) => {
  const h = await homeOf(t);
  for (const words of [['look'], ['join', 'dance-1'], ['calendar', 'interest', 'x-1'], ['say', 'hello'], ['say', 'refuse me'], ['stop']]) {
    const { answer } = await run(h, words);
    assert.equal(answer.soul, JUNO, `${words.join(' ')}: ${JSON.stringify(answer)}`);
    assert.equal(answer.who, `Juno, the default of 2 Souls here. For another, name it first: \`Pip ${words[0]}\`.`, words.join(' '));
  }
  assert.deepEqual([...new Set(h.asked.map((a) => a.soul))], [JUNO], 'soulsimulation#8102: the first Soul stays the default');
});

test('a command that names its Soul is answered with that name and no more', async (t) => {
  const h = await homeOf(t);
  for (const words of [['Pip', 'look'], ['Pip:', 'say', 'hello'], ['say', 'refuse me', '--soul', 'Pip'], ['pip', 'listening']]) {
    const { answer } = await run(h, words);
    assert.equal(answer.who, 'Pip', words.join(' '));
    // the name only: no id is added (`listening` answers with its own `soul`, as it always did)
    if (words.at(-1) !== 'listening') assert.equal(answer.soul, undefined, words.join(' '));
  }
  // a Soul with no name, named by its id: nothing added (the command gave its id)
  const ids = await homeOf(t, { [JUNO]: null, [PIP]: null });
  const byId = (await run(ids, ['look', '--soul', PIP])).answer;
  assert.deepEqual([Object.hasOwn(byId, 'soul'), Object.hasOwn(byId, 'who')], [false, false]);
  // the name is first, so a small output window keeps it
  const { out } = await run(h, ['Pip', 'look']);
  assert.match(out, /^\{"ok":true,"who":"Pip"/);
});

test('a home of one Soul, and a command of the whole home, read as they did', async (t) => {
  const one = await homeOf(t, { [JUNO]: 'Juno' });
  for (const words of [['look'], ['say', 'hello']]) assert.equal((await run(one, words)).answer.who, undefined, words.join(' '));
  const two = await homeOf(t);
  for (const words of [['list'], ['version'], ['help']]) assert.equal((await run(two, words)).answer.who, undefined, words.join(' '));
});

test('the owner\'s last line in this chat named Pip: an unnamed act, join, leave or word is refused, never Juno\'s', async (t) => {
  const h = await homeOf(t), chat = 'chat-pip';
  await ownerSays(h, chat, 'Pip: there\'s a dance tonight; go if you like.');
  h.asked.length = 0;
  for (const words of [['join', 'dance-1'], ['leave', 'dance-1'], ['say', 'hello'], ['act', 'wave'], ['stop'], ['converse', 'start', 'Bo', 'hi'], ['plan', 'act wave'], ['calendar', 'interest', 'x-1'], ['first']]) {
    const { code, answer } = await run(h, words, { chat });
    assert.equal(code, 1, words.join(' '));
    assert.equal(answer.code, 'which-soul', JSON.stringify(answer));
    assert.equal(answer.detail, 'say which Soul: --soul Pip', words.join(' '));
    assert.deepEqual(answer.try, [['Pip', ...words].map((w) => (/\s/.test(w) ? JSON.stringify(w) : w)).join(' ')]);
  }
  assert.deepEqual(h.asked, [], 'nothing was sent for any Soul');
  // a read is answered, and says whose it is; a named command runs
  assert.match((await run(h, ['look'], { chat })).answer.who, /^Juno, the default/);
  assert.equal((await run(h, ['Pip', 'say', 'hello'], { chat })).answer.who, 'Pip');
  assert.equal((await run(h, ['say', 'hello', '--soul', 'Juno'], { chat })).answer.who, 'Juno');
});

test('only a line that names another Soul refuses: Juno\'s chat, a chat with no such line and one with no id go on', async (t) => {
  const h = await homeOf(t);
  await ownerSays(h, 'chat-pip', 'Pip: dance');
  await ownerSays(h, 'chat-juno', 'Juno, say hello');
  await ownerSays(h, 'chat-none', 'Bob: say hello to Pip: she is here');
  for (const chat of ['chat-juno', 'chat-none', 'chat-new', null]) assert.equal((await run(h, ['say', 'hello'], { chat })).answer.ok, true, String(chat));
  // a line that names none (a follow-up, or a background task's end) leaves the chat with the Soul it last named
  await ownerSays(h, 'chat-pip', 'and have fun');
  assert.equal((await run(h, ['say', 'hello'], { chat: 'chat-pip' })).answer.code, 'which-soul');
  await ownerSays(h, 'chat-pip', 'Juno: you too');
  assert.equal((await run(h, ['say', 'hello'], { chat: 'chat-pip' })).answer.soul, JUNO);
  // only which Soul was named is kept, never the owner's words
  const kept = readFileSync(join(h.home, 'chats.json'), 'utf8');
  assert.doesNotMatch(kept, /hello|fun|dance/);
  // a home of one Soul keeps nothing
  const one = await homeOf(t, { [JUNO]: 'Juno' });
  await ownerSays(one, 'chat-juno', 'Juno: dance');
  assert.equal(existsSync(join(one.home, 'chats.json')), false);
});

test('the tool server answers the same: named, and refused when the chat\'s line named another', async (t) => {
  const h = await homeOf(t), slow = () => { throw new Error('not on the fast path'); };
  const env = { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: h.home, CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'chat-pip' };
  const fast = async (argv) => (await runFast(argv, { home: h.home, env, slow })).answer;
  assert.match((await fast(['say', 'hello'])).who, /^Juno, the default/);
  assert.equal((await fast(['say', 'hello', '--soul', 'Pip'])).who, 'Pip');
  await ownerSays(h, 'chat-pip', 'Pip: dance');
  const refused = await fast(['say', 'hello']);
  assert.deepEqual([refused.code, refused.detail, refused.try], ['which-soul', 'say which Soul: --soul Pip', ['Pip say hello']]);
});

test('the served skill and help start say to put the name first', () => {
  const skill = readFileSync(new URL('../../skill/SKILL.md', import.meta.url), 'utf8');
  // soulsimulation/soulsimulation#8359: a line to one Soul by name puts its name first from the first command, said
  // at the top, before any command (a chat that read it under Commands still sent a bare `pending` first); its example
  // is `pending`, which answers for one Soul (the default's, named in `who`), not the home: a chat whose example was
  // `look` still sent a bare `pending` first
  assert.ok(skill.indexOf('A line to `<name>:`') < skill.indexOf('## '), 'before the first section');
  assert.ok(skill.includes('A line to `<name>:`, or several Souls: that name first in each command, the first too: `<name> pending`.'));
  assert.match(pageText('start'), /Several Souls: name first in each command, `<name> pending`/);
});

// soulsimulation/soulsimulation#8359: a chat with two Souls in its home read `help harness` and sent a bare
// `listening yes`, which answered for the default Soul; each app's page names the Soul in it, as every command.
test('soulsimulation/soulsimulation#8359: each app\'s listener page teaches `<name> listening yes`, never a bare one', () => {
  for (const app of ['claude-code', 'codex', 'hermes', 'other']) {
    const page = pageText(`harness/${app}`);
    assert.ok(page.includes('After `<name> listening yes`'), app);
    assert.doesNotMatch(page, /(^|[^>] )`listening yes`/, app);
  }
});
