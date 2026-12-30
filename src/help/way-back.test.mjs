// Out of one of the world's bodies, asked of `help` as people say it (soulsimulation/soulsimulation#11615): the page that tells the way is named.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { help } from '../cli/souls.mjs';
import { pageAbout, pageText, taughtBy } from './pages.mjs';

const asked = (words) => { try { return help('/nowhere', null, words); } catch (e) { return { code: e.code, detail: e.message }; } };

test('the way back to a person is found by what somebody would say', () => {
  for (const words of ['a person again', 'stop being a robot', 'my own body back', 'I want to be a person again', 'I want to stop being a robot', 'give me my own body back', 'stop being a whale', 'turn me back into a person', 'I want my human body back']) {
    const a = asked(words);
    assert.equal(a.code, 'help-topics', words);
    assert.match(a.detail, /`help looks`/, words);
    assert.ok(a.detail.length <= 200, a.detail);
  }
  assert.match(pageText('looks'), /`look set casual --rejoin`/);
});

test('words no line says most of name no page: a guess is worse than none', () => {
  for (const words of ['zebra crossing paint', 'the xylophone of yesterday', 'frobnicate the quux', 'nothing like it', 'lock the door', 'my owner is asleep']) assert.equal(pageAbout(words), null, words);
});

test('`wear --help` says how it is used and how one gets out again, without the page\'s long list of settings', () => {
  const text = taughtBy('wear');
  assert.match(text, /^`wear` is a command.*`help looks`, teaches it/);
  assert.match(text, /`wear <name>` puts one on/);
  assert.match(text, /--rejoin/);
  assert.ok(!text.includes('## Settings') && text.length < pageText('looks').length / 1.5, String(text.length));
});
