// souls#7207: the stub skill in the agent apps' skills folders, and the owner's notes printed after the core. A new
// temporary folder stands for the person's own folder; the home is `<it>/.souls`, as `~/.souls`, its client in it. The paths
// are made with node:path, so the same checks hold the macOS, Linux and Windows paths where `npm run check` runs.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix, win32 } from 'node:path';
import { after, test } from 'node:test';
import { inShape } from '../cli/help-text.mjs';
import { COMMAND_WORDS, help } from '../cli/souls.mjs';
import { OWNER_HEADING, OWNER_SHOWN, skillText, staleNoteLines } from '../help/pages.mjs';
import { homeCommand } from './commands.mjs';
import { doctorCommand } from './doctor.mjs';
import { SKILL_OFFER, STUB, STUB_PLACES, earlierStubs, holdsStub, isTheHome, skillCommand, skillOffer, stubAnswer, stubFile } from './stub.mjs';

const root = realpathSync(mkdtempSync(join(tmpdir(), 'souls-7207-')));
after(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
/** A person's folder with an empty home at `.souls`, the client file in it (souls#8099). */
function person() {
  const me = join(root, `p${n++}`), home = join(me, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'soul.mjs'), '');
  return { me, home, files: STUB_PLACES.map((p) => join(me, ...p.at)) };
}
const none = async () => { throw Object.assign(new Error('offline'), { code: 'ECONNREFUSED' }); };

test('the stub never changes: its bytes are held here, under 600, naming no version and one command', () => {
  // souls#7915 changed it once, on purpose: a line addressed to a Soul by name; souls#8099 its one path, `~/.souls`;
  // soulsimulation/soulsimulation#8359 anything asked of a named Soul
  assert.equal(createHash('sha256').update(STUB).digest('hex'), 'eda18719bebde38bed25a84dfd1c4a5a0cd1af9af9783b3e7a8593772590e650',
    'the stub is fixed for every release: an app\'s folder is never upgraded (souls#7176)');
  assert.ok(Buffer.byteLength(STUB) < 600, `${Buffer.byteLength(STUB)} bytes`);
  assert.match(STUB, /^---\nname: souls\ndescription: [^\n]+\n---\n/);
  assert.deepEqual([...STUB.matchAll(/`([^`]+)`/g)].map((m) => m[1]), ['node ~/.souls/soul.mjs help skill']);
  assert.doesNotMatch(STUB, /\d+\.\d+|version/);
  assert.deepEqual([...STUB.matchAll(/help (\w+)/g)].map((m) => m[1]), ['skill'], 'no page but the core');
  assert.deepEqual(STUB_PLACES.map((p) => p.at.join('/')), ['.claude/skills/souls/SKILL.md', '.agents/skills/souls/SKILL.md']);
});

test('souls#7915: the description brings the skill in for a line addressed to a Soul by its name, and is one plain YAML value', () => {
  const d = /^description: ([^\n]+)$/m.exec(STUB)[1];
  // a plain scalar: no ": " or " #" inside, no quote or indicator first, so every app reads the whole line
  assert.doesNotMatch(d, /: | #|^["'&*!|>%@`{[\]-]/);
  assert.match(d, /addressed to someone by name/);
  assert.match(d, /a line that opens with a name and a colon/);
  assert.match(d, /one of their Souls/);
});

test('`skill install` writes the stub into both folders; a second run changes nothing; `skill remove` leaves no file', async () => {
  const { me, home, files } = person();
  assert.equal(stubAnswer(home), null, 'not asked yet: `pending` offers it');
  assert.deepEqual(Object.keys(SKILL_OFFER), ['ask', 'yes', 'no']);
  assert.deepEqual([SKILL_OFFER.yes, SKILL_OFFER.no], ['skill install', 'skill remove']);
  const before = skillCommand(home, [], { homedir: me });
  assert.deepEqual(before.files.map((f) => [f.file, f.there]), [['~/.claude/skills/souls/SKILL.md', false], ['~/.agents/skills/souls/SKILL.md', false]]);

  const first = await homeCommand(home, 'skill', ['install'], { homedir: me, env: {} });
  assert.equal(first.ok, true);
  assert.deepEqual(first.wrote, ['~/.claude/skills/souls/SKILL.md', '~/.agents/skills/souls/SKILL.md']);
  for (const f of files) assert.equal(readFileSync(f, 'utf8'), STUB, f);
  assert.equal(stubAnswer(home), 'yes', 'the owner\'s yes is kept: never asked again');
  const at = files.map((f) => statSync(f).mtimeMs), config = readFileSync(join(home, 'config.json'));

  const second = skillCommand(home, ['install'], { homedir: me });
  assert.deepEqual(second.wrote, [], 'a second run writes nothing');
  assert.deepEqual(files.map((f) => statSync(f).mtimeMs), at);
  assert.deepEqual(readFileSync(join(home, 'config.json')), config);
  assert.deepEqual(second.files.map((f) => [f.there, f.stub]), [[true, true], [true, true]]);

  const gone = skillCommand(home, ['remove'], { homedir: me });
  assert.deepEqual(gone.removed, ['~/.claude/skills/souls/SKILL.md', '~/.agents/skills/souls/SKILL.md']);
  for (const f of files) { assert.equal(existsSync(f), false, f); assert.equal(existsSync(join(f, '..')), false, 'its emptied folder too'); }
  assert.ok(existsSync(join(me, '.claude', 'skills')), 'the app\'s own skills folder stays');
  assert.equal(stubAnswer(home), 'no');
  assert.deepEqual(skillCommand(home, ['remove'], { homedir: me }).removed, [], 'again: nothing to remove');
});

test('`pending` offers the stub only where `skill install` would write it, and only until the owner answers', () => {
  const { me, home } = person();
  assert.deepEqual(skillOffer(home, me), { skill: null, skillOffer: SKILL_OFFER }, '~/.souls, not asked yet: offered');
  const elsewhere = join(me, 'projects', '.souls');
  mkdirSync(elsewhere, { recursive: true });
  assert.throws(() => skillCommand(elsewhere, ['install'], { homedir: me }), { code: 'skill-not-this-home' });
  assert.deepEqual(skillOffer(elsewhere, me), {}, 'a home install refuses is never offered it, so never asked again and again');
  skillCommand(home, ['remove'], { homedir: me });
  assert.deepEqual(skillOffer(home, me), {}, 'answered: never asked again');
});

test('`skill install` replaces an older full copy of the skill there; a home in another folder is refused', () => {
  const { me, home, files } = person();
  mkdirSync(join(files[0], '..'), { recursive: true });
  writeFileSync(files[0], '---\nname: souls\ndescription: an older copy\nmetadata:\n  version: "0.1.0"\n---\n\n# Souls\n');
  assert.deepEqual(skillCommand(home, ['install'], { homedir: me }).wrote.length, 2);
  assert.equal(readFileSync(files[0], 'utf8'), STUB);
  const elsewhere = join(me, 'projects', '.souls');
  mkdirSync(elsewhere, { recursive: true });
  assert.throws(() => skillCommand(elsewhere, ['install'], { homedir: me }), { code: 'skill-not-this-home' });
  assert.throws(() => skillCommand(home, ['add'], { homedir: me }), { code: 'skill-usage' });
});

test('`help skill` prints the core, then the owner\'s notes under their own heading; at most 2,000 bytes, the rest counted', () => {
  const { home } = person();
  const core = help(home, null, 'skill').text;
  assert.equal(core, inShape(skillText(home)), 'no notes: the core alone');
  const notes = '# My notes\nAlways greet people in French.\n';
  writeFileSync(join(home, 'owner.md'), notes);
  const text = help(home, null, 'skill').text;
  assert.ok(text.startsWith(core), 'the core first, whole');
  assert.equal(text.slice(core.length), `\n${OWNER_HEADING}\n\n${notes}`);

  const long = `${'Ünïcode line of the owner\'s, kept whole.\n'.repeat(80)}`;
  writeFileSync(join(home, 'owner.md'), long);
  const cut = help(home, null, 'skill').text.slice(core.length + `\n${OWNER_HEADING}\n\n`.length);
  const k = cut.lastIndexOf('\n\n('), shown = cut.slice(0, k + 1), said = cut.slice(k + 3);
  assert.ok(Buffer.byteLength(shown) <= OWNER_SHOWN && long.startsWith(shown) && shown.endsWith('kept whole.\n'), 'whole lines, within the limit');
  assert.equal(said, `${Buffer.byteLength(long) - Buffer.byteLength(shown)} more bytes of your owner's notes are not shown.)\n`);
});

test('`doctor` names a line of the owner\'s notes that runs a command this client no longer answers', async () => {
  const { home } = person();
  writeFileSync(join(home, 'owner.md'), 'Greet in French.\nEach dawn: `node ~/.souls/soul.mjs Ada look`, then `node ~/.souls/soul.mjs teleport home`.\n');
  assert.deepEqual(staleNoteLines('node ~/.souls/soul.mjs look\nnode ~/.souls/soul.mjs Ada look\nnode ~/.souls/soul.mjs fly', COMMAND_WORDS),
    [{ line: 3, command: 'fly' }]);
  const told = await doctorCommand(home, [], { get: none, own: null, list: () => [], commands: COMMAND_WORDS });
  assert.deepEqual(told.also.map(({ case: c, line, command }) => [c, line, command]), [['owner-notes', 2, 'teleport']]);
  assert.equal(told.healthy, true, 'never a fault');
  assert.match(told.say, /Line 2 of your owner's notes \(owner\.md\) uses `teleport`/);
});

test('holdsStub: only the stub\'s exact bytes (an upgrade skips such a copy; writes.test.mjs upgrades past one)', () => {
  const { files } = person();
  mkdirSync(join(files[0], '..'), { recursive: true });
  writeFileSync(files[0], STUB);
  assert.equal(holdsStub(files[0]), true);
  writeFileSync(files[0], STUB.replace('Run', 'run'));
  assert.equal(holdsStub(files[0]), false);
  // souls#7915: the stub before it, byte for byte, is still a stub an upgrade leaves; `skill install` replaces it
  const earlier = STUB.replace(/ Also use it for a message[^\n]+/, '');
  assert.equal(createHash('sha256').update(earlier).digest('hex'), '760ebf9545d20b1fb5b99780675b7ccce121888cf7245097221d44eef1bda00c');
  writeFileSync(files[0], earlier);
  assert.equal(holdsStub(files[0]), true);
});

test('Claude Code\'s stub follows CLAUDE_CONFIG_DIR when it is set and not empty, on macOS, Linux and Windows paths', () => {
  const [claude, agents] = STUB_PLACES;
  const cases = [
    [posix, '/Users/ada', '/Users/ada/work-claude', '/Volumes/cfg'],
    [posix, '/home/ada', '/home/ada/.config/claude', '/srv/claude'],
    [win32, 'C:\\Users\\ada', 'C:\\Users\\ada\\claude-work', 'D:\\claude'],
  ];
  for (const [path, homedir, inside, outside] of cases) {
    for (const env of [{}, { CLAUDE_CONFIG_DIR: '' }]) {
      assert.deepEqual(stubFile(claude, { homedir, env, path }), { file: path.join(homedir, '.claude', 'skills', 'souls', 'SKILL.md'),
        shown: '~/.claude/skills/souls/SKILL.md', folder: '~/.claude/skills' }, `${homedir}, unset or empty: ~/.claude`);
    }
    const set = stubFile(claude, { homedir, env: { CLAUDE_CONFIG_DIR: inside }, path });
    assert.equal(set.file, path.join(inside, 'skills', 'souls', 'SKILL.md'));
    assert.equal(set.via, 'CLAUDE_CONFIG_DIR');
    assert.match(set.shown, /^~\/[^\\]+\/skills\/souls\/SKILL\.md$/, 'inside the person\'s folder: ~/ and /');
    assert.equal(set.folder, set.shown.slice(0, -'/souls/SKILL.md'.length));
    const far = stubFile(claude, { homedir, env: { CLAUDE_CONFIG_DIR: outside }, path });
    assert.deepEqual(far, { file: path.join(outside, 'skills', 'souls', 'SKILL.md'), shown: path.join(outside, 'skills', 'souls', 'SKILL.md'),
      folder: path.join(outside, 'skills'), via: 'CLAUDE_CONFIG_DIR' }, 'outside it: the full path');
    assert.deepEqual(stubFile(agents, { homedir, env: { CLAUDE_CONFIG_DIR: outside }, path }),
      { file: path.join(homedir, '.agents', 'skills', 'souls', 'SKILL.md'), shown: '~/.agents/skills/souls/SKILL.md', folder: '~/.agents/skills' },
      '~/.agents/skills never moves');
  }
});

test('`skill install` and `skill status` use $CLAUDE_CONFIG_DIR/skills when it is set, ~/.claude/skills when it is empty', async () => {
  const { me, home } = person(), cfg = join(root, `cfg${n}`), env = { CLAUDE_CONFIG_DIR: cfg };
  const there = join(cfg, 'skills', 'souls', 'SKILL.md'), plain = join(me, '.claude', 'skills', 'souls', 'SKILL.md');
  const agents = join(me, '.agents', 'skills', 'souls', 'SKILL.md');
  const first = await homeCommand(home, 'skill', ['install'], { homedir: me, env });
  assert.deepEqual(first.wrote, [there, '~/.agents/skills/souls/SKILL.md']);
  assert.equal(readFileSync(there, 'utf8'), STUB);
  assert.equal(readFileSync(agents, 'utf8'), STUB);
  assert.equal(existsSync(plain), false, 'nothing in ~/.claude while the variable points elsewhere');
  assert.deepEqual(skillCommand(home, ['status'], { homedir: me, env }).files.map(({ folder, via, there: t, stub }) => [folder, via, t, stub]),
    [[join(cfg, 'skills'), 'CLAUDE_CONFIG_DIR', true, true], ['~/.agents/skills', undefined, true, true]], 'status names the folder it used');
  assert.deepEqual(skillCommand(home, ['install'], { homedir: me, env }).wrote, [], 'a second run writes nothing');

  const empty = skillCommand(home, ['install'], { homedir: me, env: { CLAUDE_CONFIG_DIR: '' } });
  assert.deepEqual(empty.wrote, ['~/.claude/skills/souls/SKILL.md'], 'empty is unset');
  assert.equal(empty.files[0].folder, '~/.claude/skills');
  assert.equal(empty.files[0].via, undefined);
  assert.equal(readFileSync(plain, 'utf8'), STUB);
});

test('`skill remove` also takes the stub from Claude Code\'s other folder, so a changed CLAUDE_CONFIG_DIR leaves nothing', () => {
  const { me, home } = person(), cfg = join(root, `cfg${n}`), env = { CLAUDE_CONFIG_DIR: cfg };
  skillCommand(home, ['install'], { homedir: me, env: {} });
  skillCommand(home, ['install'], { homedir: me, env });
  const files = [join(cfg, 'skills', 'souls', 'SKILL.md'), join(me, '.claude', 'skills', 'souls', 'SKILL.md'), join(me, '.agents', 'skills', 'souls', 'SKILL.md')];
  for (const f of files) assert.equal(readFileSync(f, 'utf8'), STUB, f);
  const gone = skillCommand(home, ['remove'], { homedir: me, env });
  assert.deepEqual(gone.removed, [files[0], '~/.claude/skills/souls/SKILL.md', '~/.agents/skills/souls/SKILL.md']);
  for (const f of files) { assert.equal(existsSync(f), false, f); assert.equal(existsSync(join(f, '..')), false, 'its emptied folder too'); }
  assert.ok(existsSync(join(cfg, 'skills')) && existsSync(join(me, '.claude', 'skills')), 'the app\'s own skills folders stay');

  skillCommand(home, ['install'], { homedir: me, env: { CLAUDE_CONFIG_DIR: cfg } });
  assert.deepEqual(skillCommand(home, ['remove'], { homedir: me, env: { CLAUDE_CONFIG_DIR: cfg } }).removed, [files[0], '~/.agents/skills/souls/SKILL.md'],
    'with the variable set to the same folder each time, its stub goes and nothing else is named');
});

test('souls#8099: a stub that still runs ~/souls/soul.mjs is named by doctor, kept by an upgrade, and replaced by `skill install`', async () => {
  const { me, home, files } = person();
  // the stubs as the client wrote them before ~/.souls, byte for byte
  const named = STUB.replace('a colon, or for anything asked of someone named;', 'a colon;'); // the stub before #8359
  const before = [named, named.replace(/ Also use it for a message[^\n]+/, '')].map((t) => t.replace('node ~/.souls/soul.mjs', 'node ~/souls/soul.mjs'));
  assert.deepEqual(before.map((t) => createHash('sha256').update(t).digest('hex')),
    ['cb8bd1cf5320fe46c06047d99f79fc7dd74b662acb049cc7a8f63934d09c02e5', 'df998b3f9c1e639e227d1745c18bf1a95a13e83a7708827f08962162f6cc048f']);
  files.forEach((f, k) => { mkdirSync(join(f, '..'), { recursive: true }); writeFileSync(f, before[k]); });
  assert.ok(files.every(holdsStub), 'an upgrade leaves them, as it leaves the stub');
  const where = { homedir: me, env: {} };
  assert.deepEqual(earlierStubs(where), ['~/.claude/skills/souls/SKILL.md', '~/.agents/skills/souls/SKILL.md']);
  const told = await doctorCommand(home, [], { get: none, own: null, list: () => [], ...where });
  const row = told.also?.find((a) => a.case === 'skill-earlier');
  assert.deepEqual([row?.files, row?.try], [earlierStubs(where), 'skill install'], told.text);
  assert.match(row.say, /still runs `node ~\/souls\/soul\.mjs`.*skill install` writes the current one over them; do that before ~\/souls is deleted/);
  assert.equal(told.healthy, true, 'never a fault');
  skillCommand(home, ['install'], where);
  assert.ok(files.every((f) => readFileSync(f, 'utf8') === STUB));
  assert.deepEqual(earlierStubs(where), []);
  assert.equal((await doctorCommand(home, [], { get: none, own: null, list: () => [], ...where })).also, undefined);
});

test('souls#8099: on Windows the home is ~/.souls whatever the case of its letters; elsewhere only exactly', () => {
  assert.equal(isTheHome('/Users/Ann/.Souls', '/users/ann', 'win32'), true);
  assert.equal(isTheHome('/Users/Ann/.Souls', '/users/ann', 'linux'), false);
  assert.equal(isTheHome('/users/ann/.souls', '/users/ann', 'linux'), true);
  assert.equal(isTheHome('/users/ann/souls/.souls', '/users/ann', 'win32'), false);
});

test('soulsimulation/soulsimulation#8359: the stub as it was before it named anything asked of a named Soul is held as the stub, and `skill install` writes the current one over it', () => {
  const { me, home, files } = person();
  const named = STUB.replace('a colon, or for anything asked of someone named;', 'a colon;');
  assert.notEqual(named, STUB);
  assert.equal(createHash('sha256').update(named).digest('hex'), '1e20e5c8bb4516b125e290e207838d671ce9d353fa1aa93c5ce084d486bea355', 'byte for byte the stub before');
  files.forEach((f) => { mkdirSync(join(f, '..'), { recursive: true }); writeFileSync(f, named); });
  assert.ok(files.every(holdsStub), 'an upgrade leaves it, as it leaves the stub');
  skillCommand(home, ['install'], { homedir: me, env: {} });
  assert.ok(files.every((f) => readFileSync(f, 'utf8') === STUB));
});
