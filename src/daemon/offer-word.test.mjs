// An invitation is answered by its own word or its id. `together accept together` took whichever came last, a hug for a dance.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { rowsOf } from '../brief/copy.mjs';
import { requestOf } from '../cli/request.mjs';
import { activitiesIn, activityNamed } from '../together/together.mjs';
import { bind as bindIntents } from './intents.mjs';
import { bind, give } from './ops-together.mjs';

const served = (words) => ({ activities: words.map((word) => { const kind = `test:${word.replaceAll('-', '_')}`; return { word, kind, name: `${kind}_activity@fixture`, offerer: 'test:host' }; }) });

test('the word every offer goes by answers none; its own word, `give`, `carry` and an id do', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'offer-word-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  mkdirSync(join(home, 'kinds'));
  writeFileSync(join(home, 'kinds/.activities-test.json'), JSON.stringify(served(['dance-together', 'hug'])));
  const id = (i) => `${'a'.repeat(32)}-${i}`, sent = [], copy = { roots: () => '{}' };
  rowsOf(copy).set(id(0), { id: id(0), soul: id(0), kind: 'test:body', name: 'Me', parent: id(4) });
  const deps = { copy, home, ME: id(0), seat: { world: 'test', grant: { counter: 0 } }, state: { sequence: 0 }, nextNumber: () => 1,
    logged: [{ kind: 'together', what: 'offered', touch: 'hug', offer: id(1) }, { kind: 'give', what: 'offered', offer: id(2) }, { kind: 'carry', what: 'offered', offer: id(3) }],
    ageAfter() {}, ageNow: () => ({}), heldKinds: () => ({}), groundIn: () => true, mineIn: () => [id(0)], daemon: { signedIn: true }, closing: (r) => r,
    requestAuthority: { getStore: () => null }, receiptSent() {}, awayControl: { authorize() {}, sent() {} }, send: (r) => sent.push(r), wire: { wireIntent: (_s, _c, verb, _n, _b, _e, target) => ({ verb, target }) } };
  bind(deps);
  bindIntents(deps);
  for (const action of ['accept', 'decline']) {
    const reply = (word) => give(requestOf(['together', action, word]).req), before = sent.length;
    for (const word of ['together', 'dance-together']) assert.equal((await reply(word)).code, 'together-no-offer', word);
    assert.equal(sent.length, before, 'nothing was sent');
    for (const [word, target] of [['hug', id(1)], ['give', id(2)], ['carry', id(3)], [id(1), id(1)]]) {
      assert.ok((await reply(word)).ok, word);
      assert.deepEqual(sent.at(-1), { verb: `activity:${action}`, target });
    }
  }
});

test('each activity `help together` names is one the kit has by that word', () => {
  const dir = new URL('../../kit/share/content/kinds/', import.meta.url);
  const words = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(new URL(f.replaceAll('\\', '/'), dir), 'utf8')).kind).filter(Boolean).map((k) => k.replace(/^.*:/, '').replaceAll('_', '-'));
  const line = readFileSync(new URL('../help/together.md', import.meta.url), 'utf8').split('\n').find((l) => l.includes('` offers `')), list = activitiesIn(served(words));
  const named = [...line.split('` offers ')[1].split('; `together kinds`')[0].replace(/\([^)]*\)/g, '').matchAll(/`([a-z-]+)`/g)].map((m) => m[1]);
  assert.ok(named.length > 5 && named.includes('partner-dance'), named.join(' '));
  for (const w of named) assert.ok(activityNamed(list, w), `${w}: \`together offer ${w}\``);
  assert.equal(activityNamed(list, 'dance'), null, 'several begin with it');
});

test('soulsimulation#12146: `help together` says one\'s own open offer may stay when another\'s is accepted', () => {
  assert.match(readFileSync(new URL('../help/together.md', import.meta.url), 'utf8'), /`together accept <id\|word>` \(or `decline`\); your own can stay open/);
});
