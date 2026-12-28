import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ownActEnded } from './own-act.mjs';

const NOW = Date.parse('2026-12-28T10:00:00Z'), at = (ms) => new Date(NOW + ms).toISOString();
const act = (verbs, ...answers) => ({ verbs: [].concat(verbs), answers: answers.map(([answer, ms]) => ({ answer, at: at(ms) })) });

test('an act that is going, or was just answered, is the one that ended', () => {
  assert.equal(ownActEnded([act('local:wave', ['accepted', -900])], NOW), 'wave');
  assert.equal(ownActEnded([act('local:wave_at', ['accepted', -900], ['receipt', -1])], NOW), 'wave_at');
  assert.equal(ownActEnded([act('local:bow', ['receipt', -60_000]), act('local:clap', ['accepted', -900])], NOW), 'clap', 'one long over is not');
  assert.equal(ownActEnded([act('local:walk', ['accepted', -900]), act('local:clap', ['accepted', -900])], NOW), 'clap', 'a walk ends by its own name');
});

test('never a guess: none, two it could be, words said, or a name no form has', () => {
  assert.equal(ownActEnded([], NOW), null);
  assert.equal(ownActEnded([act('local:bow', ['receipt', -60_000])], NOW), null);
  assert.equal(ownActEnded([act('local:wave', ['receipt', -5]), act('local:clap', ['accepted', -1])], NOW), null);
  assert.equal(ownActEnded([act(['local:sit', 'local:wave'], ['accepted', -1])], NOW), null);
  assert.equal(ownActEnded([act('souls:say', ['accepted', -1])], NOW), null);
  assert.equal(ownActEnded([act('local:Wave; ls', ['accepted', -1])], NOW), null);
});
