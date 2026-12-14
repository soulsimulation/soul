import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changedLine } from './release-line.mjs';

test('the merged titles make one line, without their numbers', () => {
  assert.equal(changedLine([
    'An older Node is refused first, in one line: Needs Node 22.18 or newer (soulsimulation/soulsimulation#8100) (#303)',
    'soulsimulation/soulsimulation#8261: quit on a stopped home starts nothing; a sit gives its own length (#310)',
    'Document one background process per Soul in copy measurements (#287)',
  ].join('\n')), 'What changed: An older Node is refused first, in one line: Needs Node 22.18 or newer. '
    + 'quit on a stopped home starts nothing; a sit gives its own length. Document one background process per Soul in copy measurements.');
});

test('nothing merged, or nothing read, makes no line', () => {
  assert.equal(changedLine(''), '');
  assert.equal(changedLine('\n (#12)\n'), '');
});
