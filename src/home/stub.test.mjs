// souls#7207: the stub skill in the agent apps' skills folders, and the owner's notes printed after the core. A new
// temporary folder stands for the person's own folder; the home is `<it>/souls/.souls`, as `~/souls/.souls`. The paths
// are made with node:path, so the same checks hold the macOS, Linux and Windows paths where `npm run check` runs.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { inShape } from '../cli/help-text.mjs';
import { COMMAND_WORDS, help } from '../cli/souls.mjs';
import { OWNER_HEADING, OWNER_SHOWN, skillText, staleNoteLines } from '../help/pages.mjs';
import { homeCommand } from './commands.mjs';
import { doctorCommand } from './doctor.mjs';
import { SKILL_OFFER, STUB, STUB_PLACES, holdsStub, skillCommand, skillOffer, stubAnswer } from './stub.mjs';

const root = realpathSync(mkdtempSync(join(tmpdir(), 'souls-7207-')));
after(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
/** A person's folder with an empty home at `souls/.souls`. */
function person() {
  const me = join(root, `p${n++}`), home = join(me, 'souls', '.souls');
  mkdirSync(home, { recursive: true });
  return { me, home, files: STUB_PLACES.map((p) => join(me, ...p.at)) };
}
const none = async () => { throw Object.assign(new Error('offline'), { code: 'ECONNREFUSED' }); };

test('the stub never changes: its bytes are held here, under 600, naming no version and one command', () => {
  assert.equal(createHash('sha256').update(STUB).digest('hex'), 'df998b3f9c1e639e227d1745c18bf1a95a13e83a7708827f08962162f6cc048f',
    'the stub is fixed for every release: an app\'s folder is never upgraded (souls#7176)');
  assert.ok(Buffer.byteLength(STUB) < 600, `${Buffer.byteLength(STUB)} bytes`);
  assert.match(STUB, /^---\nname: souls\ndescription: [^\n]+\n---\n/);
  assert.deepEqual([...STUB.matchAll(/`([^`]+)`/g)].map((m) => m[1]), ['node ~/souls/soul.mjs help skill']);
  assert.doesNotMatch(STUB, /\d+\.\d+|version/);
  assert.deepEqual([...STUB.matchAll(/help (\w+)/g)].map((m) => m[1]), ['skill'], 'no page but the core');
  assert.deepEqual(STUB_PLACES.map((p) => p.at.join('/')), ['.claude/skills/souls/SKILL.md', '.agents/skills/souls/SKILL.md']);
});

test('`skill install` writes the stub into both folders; a second run changes nothing; `skill remove` leaves no file', async () => {
  const { me, home, files } = person();
  assert.equal(stubAnswer(home), null, 'not asked yet: `pending` offers it');
  assert.deepEqual(Object.keys(SKILL_OFFER), ['ask', 'yes', 'no']);
  assert.deepEqual([SKILL_OFFER.yes, SKILL_OFFER.no], ['skill install', 'skill remove']);
  const before = skillCommand(home, [], { homedir: me });
  assert.deepEqual(before.files.map((f) => [f.file, f.there]), [['~/.claude/skills/souls/SKILL.md', false], ['~/.agents/skills/souls/SKILL.md', false]]);

  const first = await homeCommand(home, 'skill', ['install'], { homedir: me });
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
  assert.deepEqual(skillOffer(home, me), { skill: null, skillOffer: SKILL_OFFER }, '~/souls/.souls, not asked yet: offered');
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
  writeFileSync(join(home, '..', 'owner.md'), notes);
  const text = help(home, null, 'skill').text;
  assert.ok(text.startsWith(core), 'the core first, whole');
  assert.equal(text.slice(core.length), `\n${OWNER_HEADING}\n\n${notes}`);

  const long = `${'Ünïcode line of the owner\'s, kept whole.\n'.repeat(80)}`;
  writeFileSync(join(home, '..', 'owner.md'), long);
  const cut = help(home, null, 'skill').text.slice(core.length + `\n${OWNER_HEADING}\n\n`.length);
  const k = cut.lastIndexOf('\n\n('), shown = cut.slice(0, k + 1), said = cut.slice(k + 3);
  assert.ok(Buffer.byteLength(shown) <= OWNER_SHOWN && long.startsWith(shown) && shown.endsWith('kept whole.\n'), 'whole lines, within the limit');
  assert.equal(said, `${Buffer.byteLength(long) - Buffer.byteLength(shown)} more bytes of your owner's notes are not shown.)\n`);
});

test('`doctor` names a line of the owner\'s notes that runs a command this client no longer answers', async () => {
  const { home } = person();
  writeFileSync(join(home, '..', 'owner.md'), 'Greet in French.\nEach dawn: `node ~/souls/soul.mjs Ada look`, then `node ~/souls/soul.mjs teleport home`.\n');
  assert.deepEqual(staleNoteLines('node ~/souls/soul.mjs look\nnode ~/souls/soul.mjs Ada look\nnode ~/souls/soul.mjs fly', COMMAND_WORDS),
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
});
