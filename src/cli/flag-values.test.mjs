// soulsimulation/soulsimulation#9872: a flag with nothing after it was left out and the rest sent: `say "hello" --to` said
// aloud to everybody what was meant for one Soul. One rule for every flag that takes a value.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { requestOf } from './request.mjs';

/** Commands as the guide writes them; each flag's value is then taken away, made empty, and made another flag. */
const RIGHT = [
  ['say', 'hello', '--to', 'Bo', '--gesture', 'wave', '--for', 'm-1'], ['say', '--to', 'Bo', 'hello'], ['shout', 'hey', '--to', 'Bo'], ['say', 'hello', '--now', 'Greeting', '--key', 'k1', '--soul', 's_ada'],
  ['give', 'a:1', '--to', 'Bo'], ['invite', 'Bo', '--to', 'e:1'], ['act', 'sit:a:1', '--for', 'm-1', '--wait'], ['ack', 'm-1', 'done', '--close', 'done'],
  ['find', 'bench', '--in', 'park', '--limit', '5'], ['find', 'lamp', '--state', 'lit', '--verb', 'light'], ['resolve', 'bench', '--limit', '3'], ['find', 'bench', '--ready', '--limit', '3'],
  ['context', 'bench', '--cursor', '10'], ['browse', 'a:1', '--kind', 'eden:bench', '--cursor', '2'], ['catalog', '--cursor', '2'], ['query', '[{"find":"library"}]', '--budget', '900'],
  ['history', '--at', 'park', '--since', 'd1', '--until', 'd2'], ['history', '--thing', 'a:1'], ['history', '--soul', 'Bo', '--as', 'Ada'], ['whatson', '--hours', '1.5'],
  ['calendar', 'add', 'Dance', 'Bring a hat', '--place', 'p:1', '--in', '0', '--for', '30'], ['calendar', 'interest', 'e:1', '--for', 'm-1'], ['schedule', 'add', 'x', '--until', '9pm', '--missed', 'skip'], ['schedule', 'add', 'x', '--missed', 'late', '5m'],
  ['first', '--for', 'm-1'], ['plan', 'walk:park', '--for', 'm-1'], ['carry', 'open', 'l:1', '1', '--to', 'b:1'], ['carry', 'offer', 'Bo', '--on', 'a:1'], ['carry', 'to', 'c:1', 'b:1', '--via', 'd:1', '--go', '12:00:00'],
  ['carry', 'grip', 'a:1', 'left', '--from', 'n', '--out', '1'], ['part', 'put', 'c:1', 'b:1', '1', '--joins', 'a,b'], ['pair', 'https://world.example', '--name', 'Ada'],
];

test('a flag with nothing after it, an empty value or another flag is refused with the form, and nothing is sent; with its value it is sent', () => {
  let held = 0;
  for (const words of RIGHT) {
    const right = requestOf(words);
    assert.equal(right.refused, undefined, `${words.join(' ')}: ${right.detail}`);
    words.forEach((flag, k) => {
      if (!/^--[a-z]/.test(flag) || ['--wait', '--ready'].includes(flag)) return;
      for (const bad of [words.slice(0, k + 1), words.with(k + 1, ''), words.toSpliced(k + 1, 1, '--again')]) {
        if (flag === '--now' && bad[k + 1] === '') continue; // an empty line, as `now ""` takes it
        const out = requestOf(bad);
        assert.ok(out.refused && !out.req, `${bad.join(' ')} was sent as ${JSON.stringify(out.req)}`);
      }
      held++;
    });
  }
  assert.ok(held > 45, `${held} flags`);
  const say = requestOf(['say', 'hello', '--to']);
  assert.deepEqual([say.refused, say.req], ['flag-value', undefined]);
  assert.match(say.detail, /^--to has no value after it; nothing was sent\. say "<words>" \[--to <name>\]/);
  assert.match(requestOf(['look', '--at']).detail, /`look --help` shows the form/);
  assert.ok(requestOf(['schedule', 'add', 'x', '--missed', 'late']).refused, 'late, with no length');
  assert.ok(requestOf(['--soul']).refused, 'a flag alone is no `status`');
  for (const v of [[], [''], ['x'], ['5.5']]) assert.ok(requestOf(['wake', 'budget', '3', '--day', ...v]).refused, `wake budget 3 --day ${v}`);
  assert.match(requestOf(['wake', 'budget', '3', '--day']).detail, /^--day has no value after it; nothing was sent\. wake budget </);
  assert.deepEqual(requestOf(['wake', 'budget', '3', '--day', '5']).req, { op: 'wake', do: 'budget', hour: 3, day: 5 });
});

test('with flags in front of it, a command keeps its own flags, and a refusal names the command', () => {
  assert.match(requestOf(['--soul', 's_ada', 'look', '--at']).detail, /`look --help` shows the form/);
  assert.match(requestOf(['--key', 'k1', '--soul', 's_ada', 'say', 'hi', '--to']).detail, /say "<words>" \[--to <name>\]/);
  for (const words of [['find', 'bench', '--in', 'park'], ['browse', 'a:1', '--kind', 'eden:bench'], ['calendar', 'add', 'Dance', '--place', 'p:1', '--in', '20', '--for', '30']]) assert.deepEqual(requestOf(['--soul', 's_ada', ...words]), requestOf([...words, '--soul', 's_ada']), words[0]);
  assert.ok(requestOf(['--soul', 's_ada', 'calendar', 'add', 'Dance', '--place', 'p:1', '--in', '20m', '--for', '30']).refused);
});

test('a flag that takes a number refuses anything else by name', () => {
  for (const words of [['find', 'bench', '--limit', 'many'], ['resolve', 'bench', '--limit', '3x'], ['context', 'a', '--cursor', 'x'], ['browse', '--cursor', '-1'], ['query', '[]', '--budget', '1k'], ['whatson', '--hours', 'two'],
    ['calendar', 'add', 'Dance', '--place', 'p:1', '--in', '20m', '--for', '30'], ['calendar', 'add', 'Dance', '--place', 'p:1', '--in', '20', '--for', '1h']]) {
    const out = requestOf(words);
    assert.ok(out.refused && !out.req, words.join(' '));
    assert.match(out.detail, /takes a plain number, not /, words.join(' '));
  }
  assert.equal(requestOf(['calendar', 'add', 'Dance', 'in', 'the', 'park', '--place', 'p:1', '--in', '20', '--for', '30']).refused, 'calendar-usage', 'an unquoted title is not cut to its first words');
});
