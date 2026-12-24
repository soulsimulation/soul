// soulsimulation/soulsimulation#6444: the one thread beside a daemon's loop. The state's saver (`state-saver.mjs`, #8391) and
// the log's and trace's appender (`appender.mjs`, #8723) each had a thread of its own, and a thread is a heap of its
// own, about 7 MB a Soul. Here both are parts of one: each part has its own messages, its own shared state and its own
// end, as if it had its own thread.
//
// A line never waits for a flush, and so neither does an answer that waits for its lines: the saver's part leaves the
// thread free while its file is written (`state-saver-thread.mjs`). An append does hold the thread, so a save may wait
// behind one that hangs; a stop then writes the newest state itself, at once (`helper.test.mjs`). The thread starts with
// the first part and ends with the last; an error in either part ends it, and both are told.

import { Worker } from 'node:worker_threads';

let thread = null, given = 0;

function begin() {
  const worker = new Worker(new URL('./helper-thread.mjs', import.meta.url)), parts = new Map();
  worker.unref();
  const mine = { worker, parts };
  const tell = (event, value) => { if (thread === mine) thread = null; for (const p of [...parts.values()]) p.on[event]?.(value); };
  worker.on('message', ({ part, said }) => parts.get(part)?.on.message?.(said));
  worker.on('error', (e) => tell('error', e));
  worker.on('exit', (code) => tell('exit', code));
  return mine;
}

/**
 * A part of the thread: `kind` names its module's part (`helper-thread.mjs`), `data` is what it is opened with. It
 * takes messages (`postMessage`), tells `on.message`, `on.error` and `on.exit`, and is over at `end()`.
 */
export function helperPart(kind, data, on) {
  thread ??= begin();
  const { worker, parts } = thread, part = ++given;
  parts.set(part, { on });
  worker.postMessage({ part, open: { kind, data } });
  return {
    postMessage(said) { worker.postMessage({ part, said }); },
    end() {
      parts.delete(part);
      if (parts.size) return;
      if (thread?.worker === worker) thread = null;
      worker.terminate().catch(() => {});
    },
  };
}
