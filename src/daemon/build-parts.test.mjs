// soulsimulation/soulsimulation#10059: few lines for one who listens in the middle of a build: the first part it carries, then each that is in.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { unchargedWhy } from '../wake/turns.mjs';
import { BuildParts, LINE_EVERY_MS } from './build-parts.mjs';
import { needsTurn } from './stream-lines.mjs';

const id = (n) => `${'2b'.repeat(16)}-${n}`, GROUND = id(1), SITE = id(2), BUILD = id(3), ME = id(4), BO = id(5), CREW = id(6), part = (n) => id(100 + n), mine = [ME];
const members = [{ body: ME }, { body: BO }], S = 1000;

/** A listener of this Soul's in a build: `at(s, {carry, on, placed})` is the copy at second `s`; `reads()` what it is given then. */
function listener({ parts = 9 } = {}) {
  const b = new BuildParts();
  let rows, run, now;
  const l = {
    at(s, { carry = null, on = GROUND, placed = [], build = BUILD } = {}) {
      now = s * S;
      const crew = { id: CREW, kind: 'mars:carry_activity', parent: on, members };
      Object.defineProperty(crew, 'memberActivity', { value: build });
      rows = new Map([[SITE, { id: SITE, name: 'rack bay', parent: GROUND }], [build, { id: build, kind: 'mars:carry_activity', parent: SITE, members }], [BO, { id: BO, name: 'Bo' }], ...(carry || on !== GROUND ? [[CREW, crew]] : []),
        ...Array.from({ length: parts }, (_, k) => [part(k + 1), { id: part(k + 1), name: `beam ${k + 1}`, parent: carry === k + 1 ? CREW : placed.includes(k + 1) ? SITE : GROUND }])]);
      run = { row: rows.get(build), assembly: rows.get(SITE) };
      l.filled = `${placed.length} of ${parts} places filled`;
      b.seen(rows, run, mine);
      return l;
    },
    calls: (at = run) => b.calls(rows, at, mine, l.filled, now),
    reads(at) { const lines = l.calls(at); b.handed(lines, now); return lines.map((x) => x.note); },
    out() { b.seen(rows, null, mine); return l; },
  };
  return l;
}

test('its first part is told as it is carried, the later ones only once they are in; each once', () => {
  const l = listener();
  assert.deepEqual(l.at(0).reads(), []);
  assert.deepEqual(l.at(5, { carry: 1 }).reads(), ['you carry beam 1 with Bo, for "rack bay"; 0 of 9 places filled']);
  assert.deepEqual(l.at(9, { carry: 1 }).reads(), []);
  const [line] = l.at(30, { placed: [1] }).calls();
  assert.deepEqual([needsTurn(line), line.in, line.activity, unchargedWhy([line])], [true, [part(1)], BUILD, 'a part it carries in a build']);
  assert.deepEqual([l.reads(), l.reads()], [['beam 1 is in, carried by you and Bo; 1 of 9 places filled'], []]);
  assert.deepEqual([l.at(60, { carry: 2, placed: [1] }).reads(), l.at(70, { placed: [1, 2] }).reads()], [[], ['beam 2 is in, carried by you and Bo; 2 of 9 places filled']]);
  assert.deepEqual(l.at(99, { placed: [1, 2, 3] }).reads(), [], 'one that others carried is no news');
});

test('at most one line in 20 s: what comes sooner is in the next; a slow reader hears the state of the moment', () => {
  const l = listener();
  l.at(0, { carry: 1 }).at(5, { placed: [1] });
  assert.deepEqual(l.reads(), ['beam 1 is in, carried by you and Bo; 1 of 9 places filled'], 'in before its first line was read');
  assert.deepEqual([l.at(8, { carry: 2, placed: [1] }).reads(), l.at(12, { placed: [1, 2] }).reads(), l.at(15, { carry: 3, placed: [1, 2] }).reads()], [[], [], []]);
  assert.deepEqual(l.at(5 + LINE_EVERY_MS / S - 1, { placed: [1, 2, 3] }).reads(), []);
  assert.deepEqual(l.at(5 + LINE_EVERY_MS / S, { placed: [1, 2, 3] }).reads(), ['beam 2 and beam 3 are in, which you carried with others; 3 of 9 places filled']);
  for (const n of [4, 5, 6, 7]) l.at(30 + 2 * n, { carry: n, placed: [1, 2, 3, 4, 5, 6].filter((x) => x < n) });
  assert.deepEqual(l.at(60, { placed: [1, 2, 3, 4, 5, 6, 7] }).reads(), ['4 parts you carried are in, the last beam 7; 7 of 9 places filled']);
});

test('a part held up, one set down on the way, another build, and none', () => {
  const l = listener();
  l.at(0, { carry: 1 }).reads();
  assert.deepEqual(l.at(30, { on: part(1), placed: [1] }).reads(), ['beam 1 is in, carried by you and Bo; your crew holds it up for now; 1 of 9 places filled']);
  l.at(60, { carry: 2, placed: [1] });
  assert.deepEqual(l.at(70, { placed: [1] }).reads(), [], 'set down');
  assert.deepEqual(l.at(80, { carry: 2, placed: [1] }).at(90, { placed: [1, 2] }).reads(), ['beam 2 is in, carried by you and Bo; 2 of 9 places filled'], 'taken up again');
  l.at(120, { carry: 3, placed: [1, 2] }).at(125, { placed: [1, 2, 3] });
  assert.deepEqual(l.reads(null), [], 'left, or over: its end is said by itself');
  assert.deepEqual(l.out().at(126, { carry: 3, placed: [1, 2] }).reads(), [], 'the same build again: no first part');
  assert.deepEqual(l.at(130, { carry: 4, build: id(7) }).reads(), ['you carry beam 4 with Bo, for "rack bay"; 0 of 9 places filled'], 'a new build begins anew');
});
