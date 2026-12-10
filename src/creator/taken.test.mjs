// souls#7412: of a kind the world took at its own revision, a plain name means the world's pin (taken.mjs).
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { worldPins } from './taken.mjs';

const OLD = `eden:laundry_line@1220${'aa'.repeat(32)}`, NEW = `eden:laundry_line@1220${'bb'.repeat(32)}`;
const BENCH = `eden:bench@1220${'cc'.repeat(32)}`;
const line = `# souls-kind-taken ${OLD} ${NEW}\n`;

test('a kind the world took at its own revision is listed once, by the world\'s pin', () => {
  const kinds = { [OLD]: { admits: ['eden:camp_linen'] }, [NEW]: { admits: ['eden:camp_linen'] }, [BENCH]: { admits: [] } };
  assert.deepEqual(Object.keys(worldPins(kinds, `{1: "x"}\n${line}`)).sort(), [BENCH, OLD]);
  assert.ok(NEW in kinds, 'the library it was given is left as it was');
});

test('without the world\'s pin in the library (a kit before #7412), or without the line, nothing is dropped', () => {
  const kinds = { [NEW]: { admits: [] }, [BENCH]: { admits: [] } };
  assert.deepEqual(worldPins(kinds, line), kinds);
  assert.deepEqual(worldPins({ [OLD]: {}, [NEW]: {} }, ''), { [OLD]: {}, [NEW]: {} });
  assert.deepEqual(worldPins({ [OLD]: {}, [NEW]: {} }, `# souls-kind-taken ${OLD}\n`), { [OLD]: {}, [NEW]: {} });
});
