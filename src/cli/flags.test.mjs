// souls#6930: a flag a command does not read is refused by name, before anything is sent, for every daemon command;
// `wait` takes a number of seconds or nothing. No world, no daemon.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { OPS, requestOf } from './request.mjs';

test('an unknown flag on any daemon command is refused unknown-flag by name, never sent', () => {
  for (const op of OPS) {
    for (const at of [[op, '--no-such-flag'], [op, 'x', '--no-such-flag']]) {
      const r = requestOf(at);
      assert.equal(r.refused, 'unknown-flag', `${at.join(' ')}: ${JSON.stringify(r)}`);
      assert.equal(r.req, undefined, `${at.join(' ')}: nothing to send`);
      assert.match(r.detail, new RegExp(`^--no-such-flag: not a flag of ${op}; `));
    }
  }
  // The seats' two calls in souls#5451's rehearsal, each answered daemon-not-answering before.
  for (const flag of ['--seconds', '--help']) {
    const r = requestOf(['wait', flag, '45']);
    assert.deepEqual([r.refused, r.detail.startsWith(`${flag}: not a flag of wait; wait [<seconds>]`)], ['unknown-flag', true], r.detail);
  }
  assert.match(requestOf(['find', 'bench', '--near']).detail, /its own: --kinds, --path/, 'the refusal names what the command takes');
  // A batch item made so is refused by name too.
  assert.deepEqual(requestOf(['batch', '[{"look":"--x"}]']).req.reads, [{ op: 'look', refused: 'unknown-flag' }]);
});

test('the flags each command does read still parse, and those every command takes', () => {
  const ok = [
    ['find', 'bench', '--kinds', '--path'], ['context', 'x', '--kinds'], ['browse', '--all'], ['pending', '--check'],
    ['pair', 'https://example.test', '--name', 'Ada', '--look', 'punk', '--wait', '--within', '30', '--another'], ['start', '--within', '30'],
    ['say', 'hi', '--shout', '--to', 'Ada', '--gesture', 'wave'], ['now', '--clear'], ['plan', 'go', '--skip'],
    ['plan', 'act walk:library', '--ends', '5m'], ['converse', 'say', 'c-1', 'hi', '--private'], ['converse', 'say', 'c-1', 'hi', '--aloud'], ['listen', '--follow'],
    ['stream', '--next', '--no-replay', '--heartbeat', '25m'], ['wake', 'budget', '3', '--day', '20'],
    ['carry', 'grip', 'ab-1', 'front', '--from', 'ab-2', '--out', 'ab-3'], ['carry', 'to', 'c-1', 'ab-1', 's-1', '--via', 'ab-2'],
    ['part', 'put', 'c-1', 'ab-1', 's-1', '--joins', 'a,b'], ['act', 'sit:ab-1', '--for', 'm1', '--wait'],
    ['look', '--fresh', '--soul', 'Ada', '--now', 'resting'], ['whatson', '--hours', '2'], ['ack', 'm1', 'done', '--close', 'done'], ['say', 'hi', '--key', 'k1'],
    ['join', 'ab-1', '--told'], ['join', 'ab-1', 'dj', '--told'],
  ];
  for (const words of ok) assert.equal(requestOf(words).refused, undefined, `${words.join(' ')}: ${requestOf(words).detail}`);
});

test('wait takes a number of seconds or nothing: anything else is refused wait-usage, never sent as no number', () => {
  assert.deepEqual(requestOf(['wait']).req, { op: 'wait' });
  assert.deepEqual(requestOf(['wait', '540']).req, { op: 'wait', seconds: 540 });
  assert.deepEqual(requestOf(['wait', '0']).req, { op: 'wait', seconds: 0 });
  for (const words of [['wait', 'soon'], ['wait', '45s'], ['wait', '5', '6'], ['wait', '-5']]) {
    const r = requestOf(words);
    assert.deepEqual([r.refused, r.req], ['wait-usage', undefined], words.join(' '));
    assert.match(r.detail, /^wait \[<seconds>\]: .*30 s.*600\)$/);
  }
});

test('pair with a missing look preserves its wait limit', () => {
  const r = requestOf(['pair', 'https://example.test', '--look', '--within', '0', '--wait']);
  assert.equal(r.refused, undefined);
  assert.deepEqual(r.req, { op: 'pair', look: '', within: 0, wait: true, url: 'https://example.test' });
});

test('pair with a missing look preserves the request for another Soul', () => {
  const r = requestOf(['pair', 'https://example.test', '--look', '--another']);
  assert.equal(r.refused, undefined);
  assert.deepEqual(r.req, { op: 'pair', look: '', another: true, url: 'https://example.test' });
});

test('souls#7922: join <id> --told asks the plain join of a Soul its owner told to go and do it; the flag is no place', () => {
  assert.deepEqual(requestOf(['join', 'ab-1', '--told']).req, { op: 'join', activity: 'ab-1', told: true });
  assert.deepEqual(requestOf(['join', '--told', 'ab-1', 'dj']).req, { op: 'join', activity: 'ab-1', place: 'dj', told: true });
  assert.deepEqual(requestOf(['join', 'ab-1']).req, { op: 'join', activity: 'ab-1' });
  assert.equal(requestOf(['join', '--told']).refused, 'join-usage');
});

// soulsimulation/soulsimulation#8359: after `whatson` named `join <id>`, three chats of three sent `act "join <id>" --wait`
// and were refused (`act-needs-an-id`: a walk to a thing named "join <id>"). Such an act is that join.
test('soulsimulation/soulsimulation#8359: act join <id>, quoted or not, is the join; act leave <id> the leave; any other act is an act', () => {
  assert.deepEqual(requestOf(['act', 'join ab-1', '--wait']).req, { op: 'join', activity: 'ab-1' });
  assert.deepEqual(requestOf(['act', 'join', 'ab-1', '--wait']).req, { op: 'join', activity: 'ab-1' });
  assert.deepEqual(requestOf(['act', 'join ab-1 dj', '--soul', 'Pip']), { req: { op: 'join', activity: 'ab-1', place: 'dj' }, soul: 'Pip' });
  assert.deepEqual(requestOf(['act', 'leave ab-1']).req, { op: 'join', activity: 'ab-1', leave: true });
  // with no thing named, or a form of a thing, it stays an act, as before
  for (const argv of [['act', 'join'], ['act', 'join', '--wait'], ['act', 'join_the_dance:ab-1'], ['act', 'sit:ab-1', '--wait'], ['act', 'ab-1']]) assert.equal(requestOf(argv).req.op, 'act', argv.join(' '));
});
