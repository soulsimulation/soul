// soulsimulation/soulsimulation#6444: the thread of `helper.mjs`: each part opened here gets its own messages and answers
// under its own number.
import { parentPort } from 'node:worker_threads';
import { savesHere } from './state-saver-thread.mjs';
import { linesHere } from './appender-thread.mjs';

const KINDS = { saves: savesHere, lines: linesHere }, parts = new Map();
parentPort.on('message', ({ part, open, said }) => {
  if (open) parts.set(part, KINDS[open.kind](open.data, (answer) => parentPort.postMessage({ part, said: answer })));
  else parts.get(part)(said);
});
