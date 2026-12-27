import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { formsOf } from './forms.mjs';
import { opsOf, requestOf, VERBS } from './souls-god.mjs';

// What two of three agents tried in the wishes of 27 Dec 2026 (soulsimulation/soulsimulation#11484).
test('god <verb> --help answers with that verb\'s forms, and sends nothing', () => {
  const { forms, req } = requestOf(['place', '--help']);
  assert.equal(req, undefined);
  for (const f of ['--at x,y,z', '--yaw r', '--facing', '--row', '--beside', '--on <id>', '--what']) assert.ok(forms.includes(f), f);
  assert.doesNotMatch(forms, /#\d{4}/, 'no issue numbers');
  assert.match(requestOf(['sky', '--sun', '--help']).forms, /^god sky/, 'last word too');
  assert.match(requestOf(['free', '-h']).forms, /free WxD --near/);
  assert.match(requestOf(['look', '--help']).forms, /--eyes/);
});

test('every verb of the command but a few has forms to show', () => {
  assert.deepEqual(VERBS.filter((v) => !formsOf(v)), ['kind-words', 'reshape', 'stop']);
  assert.throws(() => requestOf(['stop', '--help']), { code: 'usage' }, 'and those refuse the word, as before');
  assert.throws(() => requestOf(['nonesuch', '--help']), { code: 'unknown-command' });
});

test('place takes --yaw, in radians as move does, and --what', () => {
  const [op] = opsOf('place', ['eden:bench', '--in', '9-1', '--at', '1,2', '--yaw', '1.5708', '--what', 'Carved by Ada.']);
  assert.equal(op.yaw, 90_000);
  assert.deepEqual(Object.values(op.fields), [{ words: 'Carved by Ada.' }]);
  assert.equal(opsOf('place', ['eden:bench', '--at', '1,2', '--yaw', '-1.5708'])[0].yaw, 270_000);
  assert.deepEqual(opsOf('place', ['eden:bench', '--at', '1,0,2', '--row', '2', '--gap', '2', '--yaw', '3.14159'])
    .map((o) => o.yaw), [180_000, 180_000], 'each of a row');
  assert.throws(() => opsOf('place', ['eden:bench', '--at', '1,2', '--yaw', 'north']), /radians/);
  assert.throws(() => requestOf(['place', 'eden:bench', '--at', '1,2', '--yaw', '1', '--facing', 'n']), /not both/);
  assert.throws(() => requestOf(['place', 'eden:bench', '--near', '9-1', '--yaw', '1']), /--near chooses a spot/);
});

test('a turn in a JSON batch is radians too; the world\'s own thousandths of a degree still pass', () => {
  const turn = (yaw) => opsOf('batch', [JSON.stringify([{ op: 'place', name: 1, kind: 'eden:bench', at: [1, 0, 2], yaw }])])[0].yaw;
  assert.deepEqual([0.5, -1.5708, 0, 90_000].map(turn), [28_648, 270_000, 0, 90_000]);
  const at = (...xz) => opsOf('batch', [JSON.stringify([{ op: 'place', name: 1, kind: 'eden:bench', at: xz }])])[0];
  assert.deepEqual([at(1, 2).at, at(1, 2).on_ground, at(1, 0, 2).on_ground], [[1000, 0, 2000], true, undefined], 'and x,z is on the ground there');
});

test('help <command> answers with the command\'s forms where no page has its name', () => {
  const said = (...words) => execFileSync(process.execPath, [fileURLToPath(new URL('./souls-god.mjs', import.meta.url)), ...words], { encoding: 'utf8' });
  assert.match(said('help', 'look'), /^god look <place\|thing/);
  assert.match(said('help', 'place'), /^# god help furnish/, 'a page first');
});
